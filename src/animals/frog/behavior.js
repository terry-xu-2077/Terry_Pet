import {createPlayer} from '../../engine/runtime.js';
import {clamp, follow, mix, smoothstep, wrapAngle} from '../../engine/math.js';
import {advanceRunFatigue} from '../../engine/athletic-traits.js';
import {hitBall, strikePhase} from '../../toys/ball.js';
import {takeoff, landing} from './clips.js';
import {aimTongue, ballReach} from './tongue.js';

export function createFrogBehavior(animal, world, random = Math.random) {
  let traits = animal.personality, nextIdle = 5, lastHit = -1, leap = null, contact = null;
  const player = createPlayer(animal, {
    onEnd() {
      if (actor.mode !== 'tennis') actor.mode = 'follow';
      actor.restTime = 0;
    }
  });
  const actor = Object.assign(player.state, {
    x:0, y:0, yaw:0, turnRate:0, speed:0, mode:'follow', following:false, restTime:0,
    ballInterest:0.72, autoPlay:false, returning:false, runTired:false, runFatigue:0,
    grabbed:false, lift:0, liftTarget:0, liftVel:0
  });

  function selectMode(mode) {
    if (actor.grabbed) return;
    leap = null;
    contact = null;
    actor.autoPlay = actor.following = false;
    actor.mode = mode;
    actor.speed = actor.restTime = 0;
    if (mode === 'tennis') actor.ballInterest = 1;
    player.play(mode === 'follow' || mode === 'tennis' ? 'idle' : mode, 0.13);
  }

  function point(x, y) {
    if (actor.grabbed) return;
    if (actor.mode === 'sleep' && actor.clipTime > 1) selectMode('follow');
    if (actor.mode !== 'follow') return;
    world.pointer = world.bounds(x, y + 14 * world.scale);
    actor.restTime = 0;
  }

  function drag(x, y) {
    const scale = world.scale;
    const target = world.bounds(x, y + 55 * scale);
    actor.liftTarget = clamp(((target.y-y) / scale - 20) / 0.927, 8, 115);
    Object.assign(actor, target);
  }

  function grab(x, y) {
    selectMode('follow');
    actor.grabbed = true;
    actor.liftVel = 0;
    drag(x, y);
  }

  function drop() {
    actor.grabbed = false;
    actor.liftTarget = 0;
    actor.liftVel = 0;
  }

  function update(dt) {
    const {bounds, toy, simTime, scale, speedFactor, directMove} = world;
    const personality = world.petPersonality ?? traits;
    const previous = actor.clipTime;
    player.advance(dt);
    if (actor.grabbed) {
      actor.lift = mix(actor.lift, actor.liftTarget, follow(16, dt));
      return;
    }
    if (actor.lift > 0) {
      actor.liftVel -= 490 * dt;
      actor.lift = Math.max(0, actor.lift + actor.liftVel * dt);
      return;
    }
    if (actor.mode !== 'follow' && actor.mode !== 'tennis') return;
    advanceRunFatigue(actor, dt, actor.clip === 'run' && actor.speed > 95 * scale, personality.endurance);
    if (!world.managedBallInterest && world.dragId === null) {
      const decay = personality.ballDecay ?? 0.085;
      actor.ballInterest = clamp(actor.ballInterest + dt * (actor.autoPlay ? -decay : 0.042));
      if (actor.ballInterest <= (personality.ballThreshold ?? 0.24)) actor.autoPlay = false;
    }
    // Finish landing before measuring the remaining distance for a crawl.
    if (actor.speed === 0) leap = null;
    if (leap) {
      const t = (leap.elapsed += dt) / leap.duration;
      const progress = clamp((t - takeoff) / (landing - takeoff));
      const step = (progress - leap.progress) * leap.length;
      leap.progress = progress;
      Object.assign(actor, bounds(actor.x + Math.sin(actor.yaw) * step, actor.y + Math.cos(actor.yaw) * step));
      if (t < 0.98) return;
      leap = null;
    }
    actor.speed = 0;
    const playing = actor.mode === 'tennis' || actor.autoPlay;
    const shot = playing && !directMove && world.dragId === null ? world.planBallShot?.(actor, animal.id, ballReach * scale) : null;
    const target = playing ? (shot && !shot.ready ? shot.approach : toy) : world.pointer;
    const dx = target ? target.x - actor.x : 0, dy = target ? target.y - actor.y : 0;
    const dist = Math.hypot(dx, dy);
    const stop = scale * (shot ? (shot.ready ? ballReach + 10 : 3) : playing ? ballReach : directMove ? 6 : 42);
    const turn = dist > scale ? wrapAngle(Math.atan2(dx, dy) - actor.yaw) : 0;

    if (actor.clip === 'tap') {
      const impact = animal.clips.tap.duration * strikePhase;
      if (!contact && actor.clipTime >= impact) contact = {x:toy.x, y:toy.y};
      if (playing && world.dragId === null && previous < impact && actor.clipTime >= impact &&
          (shot ? shot.ready : dist < (ballReach + 12) * scale)) {
        hitBall(toy, world, actor, shot?.power ?? (0.7 + 0.22 * random()), random, shot?.aim);
      }
      return;
    }

    actor.following = !!target && dist > stop + 2 * scale;
    if (actor.following || playing) {
      actor.yaw = wrapAngle(actor.yaw + clamp(turn, -dt * 8.6, dt * 8.6));
      actor.restTime = 0;
    }
    if (playing && world.dragId === null && simTime - lastHit > 0.68 &&
        (shot ? shot.ready : dist < (ballReach + 8) * scale) && (Math.abs(turn) < 0.47 || dist < 9 * scale)) {
      lastHit = simTime;
      contact = null;
      player.play('tap', 0.07);
      return;
    }
    if (actor.following && Math.abs(turn) < 0.16) {
      const remaining = (dist - stop) / scale;
      if (remaining <= 44 || world.pursuit === 0 || actor.runTired) {
        const {duration, stride} = animal.clips.walk;
        const step = Math.min(remaining, stride * speedFactor * dt / duration);
        const before = actor.clip === 'walk' ? previous : 0;
        player.play('walk', 0.1);
        actor.clipTime = before + step * duration / stride;
        actor.speed = step * scale / Math.max(dt, 1e-6);
        Object.assign(actor, bounds(actor.x + Math.sin(actor.yaw) * step * scale,
          actor.y + Math.cos(actor.yaw) * step * scale));
        return;
      }
      const run = remaining > 86;
      const clip = run ? 'run' : 'jog';
      const duration = animal.clips[clip].duration;
      const stride = run ? 114 * (world.pursuit ?? 1) : 35;
      const length = Math.min(dist - stop, stride * scale * speedFactor);
      leap = {duration, length, progress:0, elapsed:0};
      actor.speed = length / duration;
      player.play(clip, 0.06);
      actor.clipTime = 0;
      return;
    }
    if (!actor.following && !playing) {
      actor.restTime += dt;
      if (!world.managedBallInterest && actor.restTime >= nextIdle) {
        nextIdle = 5 + 4 * random();
        if (world.allowIdleBallPlay && world.dragId === null && actor.ballInterest > 0.6 &&
            random() < personality.playful * 0.5) {
          actor.autoPlay = true;
          actor.restTime = 0;
        } else {
          selectMode(random() < personality.talkative ? 'croak' : 'tilt');
        }
        return;
      }
    }
    player.play(actor.restTime > 2.5 ? 'sit' : 'idle', 0.16);
  }

  function evaluate() {
    const p = player.current();
    p.root.yaw = actor.yaw;
    if (actor.clip === 'tap' && actor.mode !== 'tap') aimTongue(p, actor, contact ?? world.toy, world.scale);
    if (actor.lift > 0) {
      p.root.y += actor.lift;
      const air = smoothstep(0, 16, actor.lift);
      const kick = Math.sin(world.simTime * 13);
      p.leftFoot.y -= (8 + 3 * kick) * air;
      p.rightFoot.y -= (8 - 3 * kick) * air;
      p.leftHand.y -= (4 - 2 * kick) * air;
      p.rightHand.y -= (4 + 2 * kick) * air;
      p.body.roll += 0.06 * kick * air;
    }
    return p;
  }

  return {actor, update, evaluate, point, grab, drag, drop, selectMode,
    resetFeet() { leap = null; actor.speed = 0; },
    setPersonality(p) { traits = p ?? animal.personality; }};
}

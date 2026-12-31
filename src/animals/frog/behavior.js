import {createPlayer} from '../../engine/runtime.js';
import {createOrganicBlink, createSpring, stepSpring} from '../../engine/dynamics.js';
import {DEG, bump, clamp, follow, mix, smoothstep, TAU, wrapAngle} from '../../engine/math.js';
import {advanceRunFatigue} from '../../engine/athletic-traits.js';
import {hitBall, strikePhase} from '../../toys/ball.js';
import {takeoff, landing} from './clips.js';
import {aimTongue, ballReach} from './tongue.js';
import {armLandingRoll, landingRollElapsed, landWithRoll} from '../roll.js';

export function createFrogBehavior(animal, world, random = Math.random) {
  let traits = animal.personality, nextIdle = 5, lastHit = -1, leap = null, contact = null, hopCooldown = 0;
  const blink = createOrganicBlink(random, {allowDouble: false, minInterval: 3.4, maxInterval: 7.2, singleDuration: 0.22});
  const landSpring = createSpring();
  const recoilSpring = createSpring();
  let blinkValue = 0, bankRoll = 0, turnLead = 0;
  let throatPhase = 0, flutterTimer = 0, nextFlutter = 1.8 + random() * 2.8;
  let headCock = 0, headCockTarget = 0, nextHeadCock = 2.6 + random() * 4.0;
  let kickPhase = 0;
  const player = createPlayer(animal, {
    onEnd(name) {
      if (actor.throwRoll?.clip === name) actor.throwRoll = null;
      if (name === 'jump' || name === 'roll') landSpring.vel -= 4.2;
      if (actor.mode !== 'tennis') actor.mode = 'follow';
      actor.restTime = 0;
    }
  });
  const actor = Object.assign(player.state, {
    x:0, y:0, yaw:0, turnRate:0, speed:0, mode:'follow', following:false, restTime:0,
    ballInterest:0.72, autoPlay:false, returning:false, runTired:false, runFatigue:0,
    grabbed:false, lift:0, liftTarget:0, liftVel:0,
    swingX:0, swingZ:0, swingVx:0, swingVz:0, prevVx:0, prevVz:0, travelVx:0, travelVz:0
  });

  function updatePendulum(dt) {
    const ax = clamp((actor.travelVx - actor.prevVx) / Math.max(0.016, dt), -2400, 2400);
    const az = clamp((actor.travelVz - actor.prevVz) / Math.max(0.016, dt), -2400, 2400);
    actor.prevVx = actor.travelVx;
    actor.prevVz = actor.travelVz;
    if (actor.grabbed || actor.lift > 0.5) {
      actor.swingVx += (-ax * 0.018 - actor.travelVx * 0.06 - actor.swingX * 52 - actor.swingVx * 6.2) * dt;
      actor.swingVz += (-az * 0.018 - actor.travelVz * 0.06 - actor.swingZ * 52 - actor.swingVz * 6.2) * dt;
      actor.swingX = clamp(actor.swingX + actor.swingVx * dt, -1.2, 1.2);
      actor.swingZ = clamp(actor.swingZ + actor.swingVz * dt, -1.2, 1.2);
      const energy = clamp(Math.hypot(actor.travelVx, actor.travelVz) / 380, 0, 1);
      kickPhase += dt * (11 + 12 * energy);
    } else {
      const dec = follow(12, dt);
      actor.swingX = mix(actor.swingX, 0, dec);
      actor.swingZ = mix(actor.swingZ, 0, dec);
      actor.swingVx *= 0.8;
      actor.swingVz *= 0.8;
    }
  }

  function stepMicroLife(dt, yawErr = 0) {
    stepSpring(landSpring, 0, 195, 10.2, dt, 0.9);
    stepSpring(recoilSpring, 0, 180, 11.5, dt, 0.7);
    bankRoll = mix(bankRoll, clamp(actor.turnRate / 8.6, -1, 1), follow(10, dt));
    const wantLead = clamp(yawErr * 0.42 + actor.turnRate * 0.032, -0.44, 0.44) *
      smoothstep(0.16, 1.35, Math.abs(actor.turnRate) + Math.abs(yawErr) * 1.5);
    turnLead = mix(turnLead, wantLead, follow(12, dt));
    const calm = actor.clip === 'idle' || actor.clip === 'sit';
    blinkValue = actor.clip === 'sleep' ? 0 : blink.advance(dt, calm);
    throatPhase += dt * (calm ? 2.4 : 4.2);
    if (calm && actor.lift <= 0) {
      flutterTimer += dt;
      if (flutterTimer >= nextFlutter + 0.65) {
        flutterTimer = 0;
        nextFlutter = 1.9 + random() * 3.4;
      }
      nextHeadCock -= dt;
      if (nextHeadCock <= 0) {
        nextHeadCock = 2.6 + random() * 4.2;
        headCockTarget = random() < 0.48 ? 0 : (random() < 0.5 ? 1 : -1) * (0.06 + random() * 0.09);
      }
    } else {
      headCockTarget = 0;
    }
    headCock = mix(headCock, headCockTarget, follow(6, dt));
  }

  function selectMode(mode) {
    if (actor.grabbed) return;
    leap = null;
    contact = null;
    hopCooldown = 0;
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
    actor.throwRoll = null;
    selectMode('follow');
    actor.grabbed = true;
    actor.liftVel = 0;
    actor.turnRate = 0;
    actor.travelVx = actor.travelVz = 0;
    drag(x, y);
    actor._gx = actor.x;
    actor._gy = actor.y;
  }

  function drop(fling) {
    actor.grabbed = false;
    actor.liftTarget = 0;
    actor.liftVel = 0;
    armLandingRoll(actor, fling);
    actor.throwVx = fling ? clamp(fling.vx / world.scale * 0.42, -340, 340) : 0;
    actor.throwVz = fling ? clamp(fling.vy / world.scale * 0.38, -270, 270) : 0;
  }

  function update(dt) {
    const {bounds, toy, simTime, scale, speedFactor, directMove} = world;
    const personality = world.petPersonality ?? traits;
    const previous = actor.clipTime;
    const prevX = actor.x, prevY = actor.y, prevYaw = actor.yaw;
    const rolling = actor.clip === 'roll' || actor.clip === 'rollForward';
    const elapsed = landingRollElapsed(actor, dt);
    if (!rolling) player.advance(dt);
    if (actor.grabbed) {
      actor.lift = mix(actor.lift, actor.liftTarget, follow(16, dt));
      const invScale = 1 / Math.max(0.35, scale);
      actor.travelVx = ((actor.x - (actor._gx ?? actor.x)) * invScale) / Math.max(0.008, dt);
      actor.travelVz = ((actor.y - (actor._gy ?? actor.y)) * invScale) / Math.max(0.008, dt);
      actor._gx = actor.x;
      actor._gy = actor.y;
      const dragSpeed = Math.hypot(actor.travelVx, actor.travelVz);
      if (dragSpeed > 35) {
        const err = wrapAngle(Math.atan2(actor.travelVx, actor.travelVz) - actor.yaw);
        const gain = clamp(dragSpeed / 260, 0.35, 1.8);
        const targetRate = clamp(err * (6.5 + 5 * gain), -640 * DEG, 640 * DEG);
        actor.turnRate = mix(actor.turnRate, targetRate, follow(9, dt));
      } else {
        actor.turnRate *= Math.exp(-6.5 * dt);
      }
      actor.yaw = wrapAngle(actor.yaw + actor.turnRate * dt);
      updatePendulum(dt);
      stepMicroLife(dt);
      return;
    }
    actor._gx = actor.x;
    actor._gy = actor.y;
    if (actor.lift > 0) {
      actor.liftVel -= 490 * dt;
      actor.lift = Math.max(0, actor.lift + actor.liftVel * dt);
      if (actor.throwRoll) {
        Object.assign(actor, bounds(actor.x + actor.throwVx * scale * dt, actor.y + actor.throwVz * scale * dt));
        const airDrag = Math.exp(-2.8 * dt);
        actor.throwVx *= airDrag;
        actor.throwVz *= airDrag;
      }
      actor.turnRate *= Math.exp(-6.5 * dt);
      actor.yaw = wrapAngle(actor.yaw + actor.turnRate * dt);
      if (actor.lift === 0) {
        landSpring.vel -= 5.4;
        actor.throwVx = actor.throwVz = 0;
        landWithRoll(actor, selectMode);
      }
      updatePendulum(dt);
      stepMicroLife(dt);
      return;
    }
    if (rolling) {
      const duration = animal.clips[actor.clip].duration;
      const direction = actor.clip === 'rollForward' ? 1 : -1;
      const travelled = q => smoothstep(0.06, 0.96, clamp(q)) * 100 * scale * direction;
      const distance = travelled((previous + elapsed) / duration) - travelled(previous / duration);
      Object.assign(actor, bounds(actor.x + Math.sin(actor.yaw) * distance, actor.y + Math.cos(actor.yaw) * distance));
      actor.speed = Math.abs(distance) / Math.max(dt, 1e-6);
      actor.turnRate = 0;
      player.advance(elapsed);
      updatePendulum(dt);
      stepMicroLife(dt);
      return;
    }

    if (actor.mode !== 'follow' && actor.mode !== 'tennis') {
      actor.turnRate = 0;
      actor.travelVx = actor.travelVz = 0;
      updatePendulum(dt);
      stepMicroLife(dt);
      return;
    }
    advanceRunFatigue(actor, dt, actor.clip === 'run' && actor.speed > 95 * scale, personality.endurance);
    if (!world.managedBallInterest && world.dragId === null) {
      const decay = personality.ballDecay ?? 0.085;
      actor.ballInterest = clamp(actor.ballInterest + dt * (actor.autoPlay ? -decay : 0.042));
      if (actor.ballInterest <= (personality.ballThreshold ?? 0.24)) actor.autoPlay = false;
    }
    const chasingBall = actor.mode === 'tennis' || actor.autoPlay || (world.pursuit ?? 0) > 0.65;
    if (hopCooldown > 0) hopCooldown = chasingBall ? 0 : Math.max(0, hopCooldown - dt);
    // Finish landing before measuring the remaining distance for a crawl.
    if (actor.speed === 0) leap = null;
    if (leap) {
      const t = (leap.elapsed += dt) / leap.duration;
      const progress = clamp((t - takeoff) / (landing - takeoff));
      const step = (progress - leap.progress) * leap.length;
      leap.progress = progress;
      // Allow subtle aiming during the pre-takeoff squat so jumps feel intentional.
      if (t < takeoff && leap.target) {
        const aim = wrapAngle(Math.atan2(leap.target.x - actor.x, leap.target.y - actor.y) - actor.yaw);
        actor.yaw = wrapAngle(actor.yaw + clamp(aim, -dt * 6.5, dt * 6.5));
      }
      Object.assign(actor, bounds(actor.x + Math.sin(actor.yaw) * step, actor.y + Math.cos(actor.yaw) * step));
      actor.turnRate = wrapAngle(actor.yaw - prevYaw) / Math.max(dt, 0.008);
      const invScale = 1 / Math.max(0.35, scale);
      actor.travelVx = ((actor.x - prevX) * invScale) / Math.max(0.008, dt);
      actor.travelVz = ((actor.y - prevY) * invScale) / Math.max(0.008, dt);
      if (t < 0.98) {
        updatePendulum(dt);
        stepMicroLife(dt);
        return;
      }
      landSpring.vel -= leap.big ? 5.6 : 3.6;
      if (!chasingBall) hopCooldown = (leap.big ? 0.44 : 0.32) + random() * 0.22;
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
      if (!contact && actor.clipTime >= impact) {
        contact = {x:toy.x, y:toy.y};
        recoilSpring.vel -= 3.2;
      }
      if (playing && world.dragId === null && previous < impact && actor.clipTime >= impact &&
          (shot ? shot.ready : dist < (ballReach + 12) * scale)) {
        hitBall(toy, world, actor, shot?.power ?? (0.7 + 0.22 * random()), random, shot?.aim);
      }
      actor.turnRate = 0;
      updatePendulum(dt);
      stepMicroLife(dt, turn);
      return;
    }

    actor.following = !!target && dist > stop + 2 * scale;
    if (actor.following || playing) {
      actor.yaw = wrapAngle(actor.yaw + clamp(turn, -dt * 8.6, dt * 8.6));
      actor.restTime = 0;
    }
    actor.turnRate = wrapAngle(actor.yaw - prevYaw) / Math.max(dt, 0.008);
    if (playing && world.dragId === null && simTime - lastHit > 0.68 &&
        (shot ? shot.ready : dist < (ballReach + 8) * scale) && (Math.abs(turn) < 0.47 || dist < 9 * scale)) {
      lastHit = simTime;
      contact = null;
      player.play('tap', 0.07);
      updatePendulum(dt);
      stepMicroLife(dt, turn);
      return;
    }
    const remaining = (dist - stop) / scale;
    const eager = (world.pursuit ?? 0) > 0.65;
    const crawlMode = remaining <= (eager ? 34 : 44) || world.pursuit === 0 || actor.runTired;
    // Allow crawling while curving into turns instead of spinning in place first.
    if (actor.following && Math.abs(turn) < (crawlMode ? 1.15 : 0.42)) {
      if (crawlMode) {
        const {duration, stride} = animal.clips.walk;
        const turnSlow = Math.max(0.38, Math.cos(turn));
        const step = Math.min(remaining, stride * speedFactor * turnSlow * dt / duration);
        const before = actor.clip === 'walk' ? previous : 0;
        player.play('walk', 0.1);
        actor.clipTime = before + step * duration / stride;
        actor.speed = step * scale / Math.max(dt, 1e-6);
        Object.assign(actor, bounds(actor.x + Math.sin(actor.yaw) * step * scale,
          actor.y + Math.cos(actor.yaw) * step * scale));
        const invScale = 1 / Math.max(0.35, scale);
        actor.travelVx = ((actor.x - prevX) * invScale) / Math.max(0.008, dt);
        actor.travelVz = ((actor.y - prevY) * invScale) / Math.max(0.008, dt);
        updatePendulum(dt);
        stepMicroLife(dt, turn);
        return;
      }
      if (!chasingBall && hopCooldown > 0) {
        player.play('idle', 0.12);
        actor.travelVx = actor.travelVz = 0;
        updatePendulum(dt);
        stepMicroLife(dt, turn);
        return;
      }
      const run = remaining > (eager ? 66 : 86);
      const clip = run ? 'run' : 'jog';
      const duration = animal.clips[clip].duration;
      const stride = run ? 114 * (world.pursuit ?? 1) : 35;
      const length = Math.min(dist - stop, stride * scale * speedFactor);
      leap = {duration, length, progress:0, elapsed:0, big:run, target};
      actor.speed = length / duration;
      player.play(clip, 0.06);
      actor.clipTime = 0;
      updatePendulum(dt);
      stepMicroLife(dt, turn);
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
        updatePendulum(dt);
        stepMicroLife(dt, turn);
        return;
      }
    }
    player.play(actor.restTime > 2.5 ? 'sit' : 'idle', 0.16);
    actor.travelVx = actor.travelVz = 0;
    updatePendulum(dt);
    stepMicroLife(dt, turn);
  }

  function evaluate() {
    const p = player.current();
    p.root.yaw = actor.yaw;
    if (actor.clip === 'tap' && actor.mode !== 'tap') aimTongue(p, actor, contact ?? world.toy, world.scale);
    // Secondary dynamics: landing squash/rebound, turn lead/bank, tongue recoil, irregular throat flutter & blinks.
    if (actor.clip !== 'sleep' && actor.lift <= 0.01) {
      if (Math.abs(landSpring.value) > 0.005) {
        p.body.y += landSpring.value * 4.8;
        p.head.y += landSpring.value * 2.8;
        p.head.pitch -= landSpring.value * 0.14;
      }
      if (Math.abs(recoilSpring.value) > 0.005) {
        p.body.z += recoilSpring.value * 2.4;
        p.head.pitch -= recoilSpring.value * 0.12;
      }
      if (actor.clip === 'idle' || actor.clip === 'sit' || actor.clip === 'walk') {
        p.body.roll += bankRoll * 0.12;
        p.head.yaw += turnLead * 0.55;
        p.head.roll += turnLead * 0.18 + headCock;
      }
      // Natural irregular frog throat-sac breathing + micro-flutter bursts.
      const breath = 0.055 * (1 - Math.cos(throatPhase));
      let flutter = 0;
      if ((actor.clip === 'idle' || actor.clip === 'sit') && flutterTimer >= nextFlutter) {
        const u = clamp((flutterTimer - nextFlutter) / 0.65);
        flutter = 0.16 * bump(u, 0.5, 0.5) * (0.5 + 0.5 * Math.sin(u * TAU * 5.5));
      }
      p.face.puff = Math.max(p.face.puff, breath + flutter);
      // Let the single calm organic blink drive idle/sit/croak/tilt so clip-level idle blinks never stack into rapid double-blinks.
      if (actor.clip === 'idle' || actor.clip === 'sit' || actor.clip === 'croak' || actor.clip === 'tilt' || actor.clip === 'beg') {
        p.face.blink = blinkValue;
      } else if (blinkValue > 0.01) {
        p.face.blink = Math.max(p.face.blink, blinkValue);
      }
    }
    if (actor.lift > 0) {
      p.root.y += actor.lift;
      const air = smoothstep(0, 16, actor.lift);
      const cy = Math.cos(actor.yaw), sy = Math.sin(actor.yaw);
      const swFwd = actor.swingX * sy + actor.swingZ * cy;
      const swSide = actor.swingX * cy - actor.swingZ * sy;
      const kick = Math.sin(kickPhase);
      p.body.roll += (0.06 * kick + swSide * 0.24) * air;
      p.body.pitch += swFwd * 0.16 * air;
      p.head.roll += swSide * 0.14 * air;
      p.leftFoot.y -= (8 + 3 * kick) * air;
      p.rightFoot.y -= (8 - 3 * kick) * air;
      p.leftFoot.x += swSide * 9 * air;
      p.rightFoot.x += swSide * 9 * air;
      p.leftFoot.z += swFwd * 8 * air;
      p.rightFoot.z += swFwd * 8 * air;
      p.leftHand.y -= (4 - 2 * kick) * air;
      p.rightHand.y -= (4 + 2 * kick) * air;
      p.leftHand.x += swSide * 7 * air;
      p.rightHand.x += swSide * 7 * air;
    }
    return p;
  }

  return {actor, update, evaluate, point, grab, drag, drop, selectMode,
    resetFeet() { leap = null; hopCooldown = 0; actor.speed = 0; },
    setPersonality(p) { traits = p ?? animal.personality; }};
}

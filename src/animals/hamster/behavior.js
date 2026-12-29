import {createPlayer} from '../../engine/runtime.js';
import {createOrganicBlink, createSpring, stepSpring} from '../../engine/dynamics.js';
import {DEG, clamp, follow, frac, mix, smoothstep, wrapAngle} from '../../engine/math.js';
import {advanceRunFatigue} from '../../engine/athletic-traits.js';
import {travelTarget} from '../../engine/motion.js';
import {hitBall, strikePhase} from '../../toys/ball.js';
import {WALK_STRIDE, RUN_STRIDE, evalLocomotion} from './clips.js';

export function createHamsterBehavior(animal, world, random = Math.random) {
  let traits = animal.personality, nextIdle = 4.5, lastHit = -1;
  const blink = createOrganicBlink(random, {allowDouble: true, minInterval: 2.6, maxInterval: 5.8, singleDuration: 0.19});
  // Underdamped springs for mochi-soft elasticity on landing, braking, turns, and ears!
  const landSpring = createSpring();
  const squashSpring = createSpring();
  const earSpring = createSpring();
  let blinkValue = 0, bankRoll = 0, turnLead = 0, brakeTilt = 0;
  let gaitMix = 0, gaitPhase = 0, prevSpeed = 0;
  let earTwitch = 0, earTwitchTimer = 2.0 + random() * 3.0;
  let headCock = 0, headCockTarget = 0, nextHeadCock = 2.4 + random() * 3.6;
  let kickPhase = 0;

  const player = createPlayer(animal, {
    sampleLive(name) {
      if (name === 'walk' || name === 'run') return evalLocomotion(gaitMix, gaitPhase);
    },
    onEnd(name) {
      if (name === 'gather') {
        actor.mode = 'eat';
        return;
      }
      if (name === 'roll' || name === 'rollForward') {
        landSpring.vel -= 3.8;
        squashSpring.vel -= 2.0;
        earSpring.vel += 2.6;
      }
      if (actor.mode !== 'tennis') actor.mode = 'follow';
      actor.restTime = 0;
    }
  });

  const actor = Object.assign(player.state, {
    x: 0, y: 0, yaw: 0, turnRate: 0, speed: 0, mode: 'follow', following: false, restTime: 0,
    ballInterest: 0.68, autoPlay: false, returning: false, runTired: false, runFatigue: 0,
    grabbed: false, lift: 0, liftTarget: 0, liftVel: 0, throwVx: 0, throwVz: 0,
    swingX: 0, swingZ: 0, swingVx: 0, swingVz: 0, prevVx: 0, prevVz: 0, travelVx: 0, travelVz: 0
  });

  function updatePendulum(dt) {
    const ax = clamp((actor.travelVx - actor.prevVx) / Math.max(0.016, dt), -2400, 2400);
    const az = clamp((actor.travelVz - actor.prevVz) / Math.max(0.016, dt), -2400, 2400);
    actor.prevVx = actor.travelVx;
    actor.prevVz = actor.travelVz;
    if (actor.grabbed || actor.lift > 0.5) {
      actor.swingVx += (-ax * 0.018 - actor.travelVx * 0.06 - actor.swingX * 54 - actor.swingVx * 6.4) * dt;
      actor.swingVz += (-az * 0.018 - actor.travelVz * 0.06 - actor.swingZ * 54 - actor.swingVz * 6.4) * dt;
      actor.swingX = clamp(actor.swingX + actor.swingVx * dt, -1.2, 1.2);
      actor.swingZ = clamp(actor.swingZ + actor.swingVz * dt, -1.2, 1.2);
      const energy = clamp(Math.hypot(actor.travelVx, actor.travelVz) / 340, 0, 1);
      kickPhase += dt * (13 + 14 * energy);
    } else {
      const dec = follow(12, dt);
      actor.swingX = mix(actor.swingX, 0, dec);
      actor.swingZ = mix(actor.swingZ, 0, dec);
      actor.swingVx *= 0.8;
      actor.swingVz *= 0.8;
    }
  }

  function stepMicroLife(dt, yawErr = 0) {
    const scale = Math.max(0.4, world.scale || 1);
    const accel = (actor.speed - prevSpeed) / Math.max(0.008, dt);
    const decel = Math.max(0, -accel);
    prevSpeed = actor.speed;

    // Smooth brake dip & ear spring driven by acceleration impulses (like cat/dynamics.js)
    brakeTilt = mix(brakeTilt, clamp(decel / (1200 * scale), 0, 1), follow(11, dt));
    const earImp = clamp(accel / (1800 * scale), -0.35, 0.35);
    earSpring.vel += earImp * 26 * dt;

    stepSpring(landSpring, 0, 185, 8.6, dt, 1.0);
    stepSpring(squashSpring, 0, 165, 8.0, dt, 0.35);
    stepSpring(earSpring, 0, 210, 10.5, dt, 0.45);

    bankRoll = mix(bankRoll, clamp(actor.turnRate / 9.2, -1, 1), follow(10, dt));
    const wantLead = clamp(yawErr * 0.46 + actor.turnRate * 0.036, -0.48, 0.48) *
      smoothstep(0.14, 1.3, Math.abs(actor.turnRate) + Math.abs(yawErr) * 1.5);
    turnLead = mix(turnLead, wantLead, follow(13, dt));

    const calm = actor.clip === 'idle' || actor.clip === 'sit';
    blinkValue = actor.clip === 'sleep' ? 0 : blink.advance(dt, calm);

    earTwitchTimer -= dt;
    if (earTwitchTimer <= 0 && calm) {
      earTwitch = 1;
      earTwitchTimer = 2.2 + random() * 3.8;
    }
    earTwitch = Math.max(0, earTwitch - dt * 5.2);

    if (calm && actor.lift <= 0) {
      nextHeadCock -= dt;
      if (nextHeadCock <= 0) {
        nextHeadCock = 2.2 + random() * 3.6;
        headCockTarget = random() < 0.45 ? 0 : (random() < 0.5 ? 1 : -1) * (0.06 + random() * 0.10);
      }
    } else {
      headCockTarget = 0;
    }
    headCock = mix(headCock, headCockTarget, follow(7, dt));
  }

  function selectMode(mode) {
    if (actor.grabbed) return;
    if (actor.mode === 'run') world.pointer = null;
    actor.autoPlay = actor.following = false;
    actor.mode = mode;
    actor.speed = actor.restTime = 0;
    if (mode === 'run') {
      world.pointer = travelTarget(actor, world);
      player.play('idle', 0.1);
      return;
    }
    if (mode === 'tennis') actor.ballInterest = 1;
    player.play(mode === 'follow' || mode === 'tennis' ? 'idle' : mode, 0.15);
  }

  function point(x, y) {
    if (actor.grabbed) return;
    if (actor.mode === 'sleep' && actor.clipTime > 1) selectMode('follow');
    if (actor.mode !== 'follow') return;
    actor.autoPlay = false;
    world.pointer = world.bounds(x, y + 14 * world.scale);
    actor.restTime = 0;
  }

  function drag(x, y) {
    const scale = world.scale;
    const target = world.bounds(x, y + 52 * scale);
    actor.liftTarget = clamp(((target.y - y) / scale - 22) / 0.927, 8, 115);
    Object.assign(actor, target);
  }

  function grab(x, y) {
    selectMode('follow');
    actor.grabbed = true;
    actor.liftVel = 0;
    actor.throwVx = actor.throwVz = 0;
    actor.turnRate = 0;
    actor.travelVx = actor.travelVz = 0;
    drag(x, y);
    actor._gx = actor.x;
    actor._gy = actor.y;
  }

  function drop() {
    actor.grabbed = false;
    actor.liftTarget = 0;
    actor.liftVel = 0;
    actor.throwVx = clamp(actor.travelVx * 0.45, -380, 380);
    actor.throwVz = clamp(actor.travelVz * 0.40, -300, 300);
  }

  function update(dt) {
    const {bounds, toy, simTime, scale, speedFactor, directMove} = world;
    const personality = world.petPersonality ?? traits;
    const previous = actor.clipTime;
    const prevX = actor.x, prevY = actor.y, prevYaw = actor.yaw;
    player.advance(dt);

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
        const gain = clamp(dragSpeed / 250, 0.35, 1.8);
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
      actor.liftVel -= 520 * dt;
      actor.lift = Math.max(0, actor.lift + actor.liftVel * dt);
      Object.assign(actor, bounds(actor.x + actor.throwVx * scale * dt, actor.y + actor.throwVz * scale * dt));
      actor.throwVx *= Math.exp(-2.8 * dt);
      actor.throwVz *= Math.exp(-2.8 * dt);
      actor.turnRate *= Math.exp(-6.5 * dt);
      actor.yaw = wrapAngle(actor.yaw + actor.turnRate * dt);
      if (actor.lift === 0) {
        // Cushioned mochi bounce on landing!
        landSpring.vel -= 6.2;
        squashSpring.vel -= 3.4;
        earSpring.vel += 4.2;
        actor.throwVx = actor.throwVz = 0;
      }
      updatePendulum(dt);
      stepMicroLife(dt);
      return;
    }

    if (actor.clip === 'roll' || actor.clip === 'rollForward') {
      const duration = animal.clips[actor.clip].duration;
      const direction = actor.clip === 'rollForward' ? 1 : -1;
      const travelled = q => smoothstep(0.06, 0.96, clamp(q)) * 105 * scale * direction;
      const distance = travelled(actor.clipTime / duration) - travelled(previous / duration);
      Object.assign(actor, bounds(actor.x + Math.sin(actor.yaw) * distance, actor.y + Math.cos(actor.yaw) * distance));
      actor.speed = Math.abs(distance) / Math.max(dt, 1e-6);
      actor.turnRate = 0;
      updatePendulum(dt);
      stepMicroLife(dt);
      return;
    }

    const sprint = actor.mode === 'run';
    if (!sprint && actor.mode !== 'follow' && actor.mode !== 'tennis') {
      actor.speed = mix(actor.speed, 0, follow(10, dt));
      actor.turnRate = 0;
      actor.travelVx = actor.travelVz = 0;
      updatePendulum(dt);
      stepMicroLife(dt);
      return;
    }

    advanceRunFatigue(actor, dt, actor.clip === 'run' && actor.speed > 115 * scale, personality.endurance);
    if (!world.managedBallInterest && world.dragId === null) {
      const decay = personality.ballDecay ?? 0.085;
      actor.ballInterest = clamp(actor.ballInterest + dt * (actor.autoPlay ? -decay : 0.045));
      if (actor.ballInterest <= (personality.ballThreshold ?? 0.24)) actor.autoPlay = false;
    }

    const playing = actor.mode === 'tennis' || actor.autoPlay;
    const ballReach = animal.ballReach ?? 34;
    const shot = playing && !directMove && world.dragId === null
      ? world.planBallShot?.(actor, animal.id, ballReach * scale) : null;
    const target = playing ? (shot && !shot.ready ? shot.approach : toy) : world.pointer;
    const dx = target ? target.x - actor.x : 0;
    const dy = target ? target.y - actor.y : 0;
    const dist = Math.hypot(dx, dy);
    const stop = scale * (shot ? (shot.ready ? ballReach + 8 : 3) : playing ? ballReach : directMove || sprint ? 6 : 38);
    const turn = dist > scale ? wrapAngle(Math.atan2(dx, dy) - actor.yaw) : 0;

    if (actor.clip === 'tap') {
      actor.speed = mix(actor.speed, 0, follow(12, dt));
      const impact = animal.clips.tap.duration * strikePhase;
      if (playing && world.dragId === null && previous < impact && actor.clipTime >= impact &&
          (shot ? shot.ready : dist < (ballReach + 12) * scale)) {
        hitBall(toy, world, actor, shot?.power ?? (0.72 + 0.22 * random()), random, shot?.aim);
        squashSpring.vel -= 1.8;
      }
      actor.turnRate = 0;
      updatePendulum(dt);
      stepMicroLife(dt, turn);
      return;
    }

    actor.following = !!target && dist > stop + 2 * scale;
    if (sprint && !actor.following) selectMode('follow');
    if (actor.following || playing) {
      const turnGain = clamp(Math.abs(turn) * 6.8, 3.2, 10.5);
      actor.yaw = wrapAngle(actor.yaw + clamp(turn, -dt * turnGain, dt * turnGain));
      actor.restTime = 0;
    }
    actor.turnRate = wrapAngle(actor.yaw - prevYaw) / Math.max(dt, 0.008);

    if (playing && world.dragId === null && simTime - lastHit > 0.56 &&
        (shot ? shot.ready : dist < (ballReach + 8) * scale) && (Math.abs(turn) < 0.52 || dist < 9 * scale)) {
      lastHit = simTime;
      player.play('tap', 0.07);
      updatePendulum(dt);
      stepMicroLife(dt, turn);
      return;
    }

    // Chase on all fours. Keep the last few steps slow enough to push with the paws.
    const maxWalk = (WALK_STRIDE / animal.clips.walk.duration) * scale * speedFactor;
    const runSpeed = RUN_STRIDE / animal.clips.run.duration;
    const eager = sprint || playing || (world.pursuit ?? 0) > 0.65;
    const maxRun = runSpeed * scale * (eager ? Math.max(speedFactor, 1.38) : speedFactor);
    const remaining = Math.max(0, (dist - stop) / scale);
    let targetSpeed = 0;
    if (actor.following && Math.abs(turn) < 1.35) {
      const turnSlow = Math.max(0.36, Math.cos(turn));
      const canRun = !actor.runTired && world.pursuit !== 0;
      const desired = canRun
        ? mix(maxWalk, maxRun, smoothstep(eager ? 18 : 48, eager ? 76 : 135, remaining))
        : maxWalk;
      // Smooth arrival braking so the hamster never snaps to a halt
      const arrive = smoothstep(0, 26, remaining);
      targetSpeed = desired * turnSlow * Math.max(0.28, arrive);
    }

    const accelRate = targetSpeed > actor.speed ? (eager ? 14 : 9.5) : (eager ? 18 : 11.5);
    actor.speed = mix(actor.speed, targetSpeed, follow(accelRate, dt));
    if (!actor.following) actor.speed = 0;

    const targetMix = smoothstep(maxWalk * 0.82, maxRun * 0.88, actor.speed);
    gaitMix = mix(gaitMix, targetMix, follow(targetMix > gaitMix ? 7.5 : 6.5, dt));

    if (actor.speed > 2 * scale) {
      const step = Math.min(Math.max(0, dist - stop), actor.speed * dt);
      Object.assign(actor, bounds(actor.x + Math.sin(actor.yaw) * step, actor.y + Math.cos(actor.yaw) * step));
      const moved = Math.hypot(actor.x - prevX, actor.y - prevY);
      const stridePx = mix(WALK_STRIDE, RUN_STRIDE, gaitMix) * scale;
      gaitPhase = frac(gaitPhase + moved / Math.max(12, stridePx));
      const clipName = gaitMix > 0.55 ? 'run' : 'walk';
      player.play(clipName, 0.14);
      actor.clipTime = gaitPhase * animal.clips[clipName].duration;
      const invScale = 1 / Math.max(0.35, scale);
      actor.travelVx = ((actor.x - prevX) * invScale) / Math.max(0.008, dt);
      actor.travelVz = ((actor.y - prevY) * invScale) / Math.max(0.008, dt);
      updatePendulum(dt);
      stepMicroLife(dt, turn);
      return;
    }

    if (!actor.following && !playing) {
      actor.restTime += dt;
      if (!world.managedBallInterest && actor.restTime >= nextIdle) {
        nextIdle = 4.5 + 4.0 * random();
        if (world.allowIdleBallPlay && world.dragId === null && actor.ballInterest > 0.6 &&
            random() < personality.playful * 0.5) {
          actor.autoPlay = true;
          actor.restTime = 0;
        } else {
          const r = random();
          selectMode(r < 0.34 ? 'wash' : r < 0.68 ? 'stuff' : 'squeak');
        }
        updatePendulum(dt);
        stepMicroLife(dt, turn);
        return;
      }
    }

    player.play(actor.restTime > 2.4 ? 'sit' : 'idle', 0.18);
    actor.travelVx = actor.travelVz = 0;
    updatePendulum(dt);
    stepMicroLife(dt, turn);
  }

  function evaluate() {
    const p = player.current();
    p.root.yaw = actor.yaw;

    if (actor.clip !== 'sleep' && actor.lift <= 0.01) {
      // Elastic landing & braking squash-and-stretch springs across the articulated spine
      if (Math.abs(landSpring.value) > 0.004) {
        p.pelvis.y += landSpring.value * 3.0;
        p.chest.y += landSpring.value * 4.4;
        p.head.y += landSpring.value * 5.0;
        p.head.pitch -= landSpring.value * 0.14;
      }
      if (Math.abs(squashSpring.value) > 0.003) {
        p.root.squash = (p.root.squash ?? 1) + squashSpring.value * 0.28;
      }
      if (actor.clip === 'idle' || actor.clip === 'sit' || actor.clip === 'walk' || actor.clip === 'jog' || actor.clip === 'run') {
        // Wave-turn propagation (like cat!): head leads -> chest follows -> pelvis trails!
        p.pelvis.x -= 1.1 * turnLead;
        p.chest.x  += 1.4 * turnLead;
        p.head.x   += 2.6 * turnLead;
        p.pelvis.roll += 0.08 * turnLead + bankRoll * 0.10;
        p.chest.roll  -= 0.10 * turnLead - bankRoll * 0.14;
        p.head.yaw += turnLead * 0.56;
        p.head.roll += turnLead * 0.18 + headCock;
        p.chest.y -= brakeTilt * 2.4;
        p.head.y -= brakeTilt * 2.0;
        p.root.squash = (p.root.squash ?? 1) - brakeTilt * 0.07;
        p.head.pitch += brakeTilt * 0.14;
      }
      p.face.earFold = clamp((p.face.earFold || 0) + earSpring.value * 0.55, -0.35, 0.75);
      if (earTwitch > 0.01) {
        p.face.earFold = Math.max(p.face.earFold, Math.sin(earTwitch * Math.PI) * 0.28);
      }
      if (actor.clip === 'idle' || actor.clip === 'sit' || actor.clip === 'squeak' || actor.clip === 'beg') {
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
      p.root.squash = (p.root.squash ?? 1) + 0.08 * air;
      p.pelvis.roll += (0.06 * kick + swSide * 0.22) * air;
      p.chest.roll += swSide * 0.16 * air;
      p.root.pitch += swFwd * 0.16 * air;
      p.head.roll += swSide * 0.14 * air;
      p.leftFoot.y -= (2.2 + 2.2 * kick) * air;
      p.rightFoot.y -= (2.2 - 2.2 * kick) * air;
      p.leftFoot.x += swSide * 4.5 * air;
      p.rightFoot.x += swSide * 4.5 * air;
      p.leftFoot.z += swFwd * 4.0 * air;
      p.rightFoot.z += swFwd * 4.0 * air;
      p.leftHand.y -= (2.0 - 2.2 * kick) * air;
      p.rightHand.y -= (2.0 + 2.2 * kick) * air;
      p.leftHand.x += swSide * 4.5 * air;
      p.rightHand.x += swSide * 4.5 * air;
    }
    return p;
  }

  return {
    actor, update, evaluate, point, grab, drag, drop, selectMode,
    resetFeet() { actor.speed = 0; gaitMix = 0; },
    setPersonality(p) { traits = p ?? animal.personality; }
  };
}

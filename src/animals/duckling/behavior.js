import {advanceRunFatigue} from '../../engine/athletic-traits.js';
import {clinginess} from '../../engine/clingy.js';
import {createOrganicBlink, createSpring, stepSpring} from '../../engine/dynamics.js';
import {createPlayer, createPoseLayer} from '../../engine/runtime.js';
import {steer, travelTarget} from '../../engine/motion.js';
import {DEG, TAU, clamp, follow, frac, mix, smoothstep, wrapAngle, bump, win} from '../../engine/math.js';
import {advanceFlight} from './flight.js';
import {wings} from './pose.js';
import {hitBall} from '../../toys/ball.js';

const motion = {
  maxTurn: 430 * DEG, walk: 85, run: 370, accelerate: 900, brake: 1200, decelerate: 1300,
  near: 78, far: 170
};
const dash = {...motion, near: 10, far: 74};
const gaits = ['walk', 'jog', 'run'];

export function createDuckBehavior(animal, world, random = Math.random) {
  const gazePose = createPoseLayer();
  const blink = createOrganicBlink(random);
  const wingSpring = createSpring();
  const tailSpring = createSpring();
  const tailPitchSpring = createSpring();
  const landSpring = createSpring();
  let flyOnNextChance = true;
  let phase = 0, gait = 0, lastHit = -1, nextFlight = 0, gaze = 0;
  let flightRunUp = 0;
  let prevSpeed = 0, brakeTilt = 0, bankRoll = 0, turnLead = 0, blinkValue = 0;
  let tailShakeTimer = 0, nextTailShake = 2.8 + random() * 4.5;
  let headCock = 0, headCockTarget = 0, nextHeadCock = 2.2 + random() * 3.5;
  const strides = gaits.map(name => animal.clips[name]);
  const player = createPlayer(animal, {
    sampleLive(name) {
      if (animal.clips[name].sync === 'gait') {
        const i = gait < 1 ? 0 : 1;
        return animal.pose.lerp(strides[i].pose(phase), strides[i + 1].pose(phase), gait - i);
      }
    },
    onEnd(name) {
      if (name === 'fly' || name === 'jump') {
        landSpring.vel -= 4.2;
        wingSpring.vel += 2.6;
      }
      if (name === 'fly') {
        gait = 0;
        flightRunUp = 0;
        prevSpeed = 0;
        actor.speed = 0;
        actor.flightTarget = null;
        if (actor.mode === 'fly') world.pointer = null;
        if (actor.mode === 'tennis' || actor.autoPlay) {
          lastHit = world.simTime;
          if (!world.managedBallInterest) actor.ballInterest = Math.max(0, actor.ballInterest - 0.12);
        }
      }
      if (actor.mode !== 'tennis') actor.mode = 'follow';
      actor.restTime = 0;
    }
  });
  const actor = Object.assign(player.state, {
    x: 0, y: 0, yaw: 0, turnRate: 0, speed: 0, restTime: 0, following: false, mode: 'follow',
    // Autonomous idle & hidden ball-interest state
    runFatigue: 0, runTired: false, ballInterest: 0.72, ballThreshold: 0.24,
    autoPlay: false, returning: false, homeX: 0, homeY: 0,
    quackTime: -1, autoEmoteTimer: 0,
    nextIdleAct: 3.5 + random() * 4.0, quirkCooldown: 0,
    // Grab & pendulum inertia state
    grabbed: false, lift: 0, liftVel: 0, liftTarget: 0, grabOffX: 0, grabOffY: 0, grabQuackTimer: 0,
    throwVx: 0, throwVz: 0,
    flapPhase: 0, flapSpeed: 14,
    swingX: 0, swingZ: 0, swingVx: 0, swingVz: 0, prevVx: 0, prevVz: 0, travelVx: 0, travelVz: 0
  });

  function placeGrab(x, y) {
    const {scale, bounds} = world;
    const sc = Math.max(0.4, scale);
    const neckY = 35 * sc * 0.927;
    const neckX = Math.sin(actor.yaw) * 4 * sc;
    const defaultLift = 34;
    const desiredY = y + neckY + defaultLift * sc * 0.927;
    const p = bounds(x - neckX, desiredY);
    actor.x = p.x;
    actor.y = p.y;
    actor.liftTarget = clamp((actor.y - y - neckY) / (sc * 0.927), 8, 115);
  }

  function grab(x, y) {
    actor.grabbed = true;
    actor.mode = 'follow';
    actor.following = false;
    actor.speed = 0;
    actor.autoPlay = false;
    actor.returning = false;
    actor.autoEmoteTimer = 0;
    actor.liftVel = 0;
    placeGrab(x, y);
    actor._gx = actor.x;
    actor._gy = actor.y;
    player.play('idle', 0.14);
    if (actor.quackTime < 0 && random() < 0.7) actor.quackTime = 0;
    actor.grabQuackTimer = 2.0 + random() * 2.6;
  }

  function drag(x, y) {
    if (!actor.grabbed) return;
    placeGrab(x, y);
  }

  function drop() {
    if (!actor.grabbed) return;
    actor.grabbed = false;
    actor.liftTarget = 0;
    actor.liftVel = 0;
    actor.throwVx = clamp(actor.travelVx * 0.48, -400, 400);
    actor.throwVz = clamp(actor.travelVz * 0.42, -300, 300);
    actor.restTime = 0;
  }

  function selectMode(mode, destination = null) {
    if (actor.grabbed) {
      if (mode === 'quack') actor.quackTime = 0;
      return;
    }
    if (mode === 'fly' && actor.mode === 'fly') return;
    if (actor.mode === 'run' || actor.mode === 'fly') world.pointer = null;
    actor.mode = mode;
    actor.restTime = 0;
    actor.following = false;
    actor.autoPlay = false;
    actor.returning = false;
    actor.autoEmoteTimer = 0;
    if (mode === 'run' || mode === 'fly') {
      world.pointer = destination ?? travelTarget(actor, world);
      flightRunUp = 0;
      return;
    }
    if (mode === 'tennis') {
      actor.ballInterest = 1;
      if (Math.abs(world.toy.vx) < 20) world.toy.vx = world.toy.x > actor.x ? -75 : 75;
      player.play('idle');
    } else player.play(mode === 'follow' ? 'idle' : mode);
  }

  function takeOff() {
    actor.takeoffSpeed = actor.speed;
    actor.flightTarget = world.pointer;
    actor.turnRate = 0;
    actor.following = false;
    if (actor.mode === 'fly') nextFlight = world.simTime + 2.8;
    player.play('fly', 0.1);
  }

  function point(x, y) {
    if (actor.grabbed) return;
    if (actor.mode === 'sleep' && actor.clipTime > 1.2) selectMode('follow');
    if (actor.mode !== 'follow') return;
    actor.autoPlay = false;
    actor.returning = false;
    actor.autoEmoteTimer = 0;
    world.pointer = world.bounds(x, y + 14 * world.scale);
    actor.restTime = 0;
  }

  function updatePendulum(dt) {
    const ax = clamp((actor.travelVx - actor.prevVx) / Math.max(0.016, dt), -2400, 2400);
    const az = clamp((actor.travelVz - actor.prevVz) / Math.max(0.016, dt), -2400, 2400);
    actor.prevVx = actor.travelVx;
    actor.prevVz = actor.travelVz;
    if (actor.grabbed || actor.lift > 0.5) {
      actor.swingVx += (-ax * 0.018 - actor.travelVx * 0.065 - actor.swingX * 58 - actor.swingVx * 6.8) * dt;
      actor.swingVz += (-az * 0.018 - actor.travelVz * 0.065 - actor.swingZ * 58 - actor.swingVz * 6.8) * dt;
      actor.swingX = clamp(actor.swingX + actor.swingVx * dt, -1.25, 1.25);
      actor.swingZ = clamp(actor.swingZ + actor.swingVz * dt, -1.25, 1.25);
    } else {
      const dec = follow(12, dt);
      actor.swingX = mix(actor.swingX, 0, dec);
      actor.swingZ = mix(actor.swingZ, 0, dec);
      actor.swingVx *= 0.8; actor.swingVz *= 0.8;
    }
  }

  function update(dt) {
    const {toy, scale, simTime, speedFactor, bounds} = world;
    const traits = world.petPersonality;
    const ballThreshold = traits?.ballThreshold ?? actor.ballThreshold;
    if (world.managedBallInterest) {
      advanceRunFatigue(actor, dt, actor.clip === 'run' && actor.speed > 95 * scale, traits?.endurance);
    }
    actor.quirkCooldown = Math.max(0, actor.quirkCooldown - dt);
    if (actor.quackTime >= 0) {
      actor.quackTime += dt;
      if (actor.quackTime >= animal.clips.quack.duration) actor.quackTime = -1;
    }
    if (actor.autoEmoteTimer > 0) {
      actor.autoEmoteTimer -= dt;
      if (actor.autoEmoteTimer <= 0) {
        actor.autoEmoteTimer = 0;
        if (actor.mode === 'follow') player.play('idle', 0.22);
      }
    }
    if (actor.grabbed) {
      player.advance(dt);
      actor.lift = mix(actor.lift, actor.liftTarget, follow(16, dt));
      const invScale = 1 / Math.max(0.35, scale);
      actor.travelVx = ((actor.x - (actor._gx ?? actor.x)) * invScale) / Math.max(0.008, dt);
      actor.travelVz = ((actor.y - (actor._gy ?? actor.y)) * invScale) / Math.max(0.008, dt);
      actor._gx = actor.x; actor._gy = actor.y;
      const dragSpeed = Math.hypot(actor.travelVx, actor.travelVz);
      const targetFlap = clamp(14 + dragSpeed * 0.045, 14, 40);
      actor.flapSpeed = mix(actor.flapSpeed, targetFlap, follow(10, dt));
      actor.flapPhase += dt * actor.flapSpeed;
      if (dragSpeed > 35) {
        const err = wrapAngle(Math.atan2(actor.travelVx, actor.travelVz) - actor.yaw);
        const gain = clamp(dragSpeed / 260, 0.35, 1.8);
        const targetRate = clamp(err * (4.5 + 3.5 * gain), -420 * DEG, 420 * DEG);
        actor.turnRate = mix(actor.turnRate, targetRate, follow(9, dt));
      } else {
        actor.turnRate *= Math.exp(-6.5 * dt);
      }
      actor.yaw = wrapAngle(actor.yaw + actor.turnRate * dt);
      actor.grabQuackTimer -= dt;
      if (actor.grabQuackTimer <= 0) {
        actor.grabQuackTimer = 2.0 + random() * 2.8;
        if (actor.quackTime < 0 && random() < 0.6) actor.quackTime = 0;
      }
      updatePendulum(dt);
      return;
    }
    actor._gx = actor.x; actor._gy = actor.y;
    if (actor.lift > 0) {
      player.advance(dt);
      actor.liftVel -= 460 * dt;
      actor.lift = Math.max(0, actor.lift + actor.liftVel * dt);
      const nextP = bounds(actor.x + actor.throwVx * scale * dt, actor.y + actor.throwVz * scale * dt);
      actor.x = nextP.x; actor.y = nextP.y;
      actor.travelVx = actor.throwVx;
      actor.travelVz = actor.throwVz;
      const airDrag = Math.exp(-2.6 * dt);
      actor.throwVx *= airDrag;
      actor.throwVz *= airDrag;
      actor.turnRate *= Math.exp(-6.5 * dt);
      actor.yaw = wrapAngle(actor.yaw + actor.turnRate * dt);
      // Flutter wings actively while descending
      actor.flapSpeed = mix(actor.flapSpeed, 28, follow(10, dt));
      actor.flapPhase += dt * actor.flapSpeed;
      if (actor.lift === 0) {
        landSpring.vel -= 4.8;
        wingSpring.vel += 3.0;
        actor.liftVel = 0; actor.throwVx = 0; actor.throwVz = 0; actor.restTime = 0;
      }
      updatePendulum(dt);
      return;
    }

    const previous = actor.clipTime;
    player.advance(dt);
    if (actor.clip === 'fly') {
      advanceFlight(animal, actor, world, previous, dt, random);
      return;
    }
    const playing = actor.mode === 'tennis' || actor.autoPlay, running = actor.mode === 'run' || actor.mode === 'fly';
    const shot = playing && !world.directMove && world.dragId === null
      ? world.planBallShot?.(actor, animal.id, 42 * scale) : null;
    const target = playing
      ? shot ? (shot.ready ? toy : shot.approach) : {x: toy.x, y: toy.y + 17 * scale}
      : actor.returning ? {x: actor.homeX, y: actor.homeY} : world.pointer;
    const dx = target ? target.x - actor.x : 0;
    const dy = target ? target.y - actor.y : 0;
    const dist = Math.hypot(dx, dy);
    const heading = dist > 1 ? Math.atan2(dx, dy) : actor.yaw;
    const direct = Boolean(world.directMove) && !playing && !actor.returning;
    const stopDist = (shot ? (shot.ready ? 55 : 5) : running ? 6 : playing ? 33 : direct ? 8 : 42) * scale;
    const startPad = (shot ? 3 : direct ? 4 : 13) * scale;
    const active = (running || playing || actor.mode === 'follow') && (direct || actor.autoEmoteTimer <= 0);
    const peck = actor.clip === 'peck';

    if (!active || peck || dist <= stopDist) {
      actor.following = false;
      if (actor.returning && dist <= stopDist) {
        actor.returning = false;
        actor.restTime = 0;
        actor.nextIdleAct = 3.5 + random() * 4.0;
      }
    } else if (dist > stopDist + startPad) actor.following = true;

    // Hidden ball-interest fatigue while playing, and recovery while resting.
    if (playing && world.dragId === null && !world.managedBallInterest) {
      actor.ballInterest = Math.max(0, actor.ballInterest - dt * (traits?.ballDecay ?? 0.085));
      if (actor.autoPlay && actor.ballInterest <= ballThreshold && !peck) {
        actor.autoPlay = false;
        actor.returning = true;
        actor.following = true;
      }
    } else if (!playing && !world.managedBallInterest) {
      actor.ballInterest = Math.min(1, actor.ballInterest + dt * 0.042);
    }

    if (running && !actor.following && actor.speed === 0) {
      selectMode('follow');
      return;
    }
    const x = actor.x, y = actor.y;
    const {maxWalk} = steer(actor, dt, running ? dash : motion, {
      heading, dist, stopDist, canMove: active && !peck, aim: playing && (shot ? shot.ready : dist > 10),
      scale, speedFactor, bounds, pursuit: world.pursuit, runTired: actor.runTired
    });
    const invScale = 1 / Math.max(0.35, scale);
    actor.travelVx = ((actor.x - x) * invScale) / Math.max(0.008, dt);
    actor.travelVz = ((actor.y - y) * invScale) / Math.max(0.008, dt);
    updatePendulum(dt);
    // Secondary dynamics: turn banking, brake dip, wing/tail springs, organic blinks & idle tail-feather shake.
    const decel = Math.max(0, (prevSpeed - actor.speed) / Math.max(dt, 0.001));
    const accel = (actor.speed - prevSpeed) / Math.max(dt, 0.008);
    prevSpeed = actor.speed;
    brakeTilt = mix(brakeTilt, clamp(decel / (1400 * scale), 0, 1), follow(12, dt));
    bankRoll = mix(bankRoll, clamp(actor.turnRate / motion.maxTurn, -1, 1), follow(10, dt));
    const yawErr = active ? wrapAngle(heading - actor.yaw) : 0;
    const wantLead = clamp(yawErr * 0.42 + actor.turnRate * 0.035, -0.45, 0.45) *
      smoothstep(0.18, 1.4, Math.abs(actor.turnRate) + Math.abs(yawErr) * 1.6);
    turnLead = mix(turnLead, wantLead, follow(13, dt));
    const accelNorm = clamp(accel / (1200 * Math.max(0.4, scale)), -1, 1);
    stepSpring(wingSpring, brakeTilt * 0.42 + Math.max(0, accelNorm) * 0.24, 150, 10.5, dt, 0.75);
    stepSpring(tailSpring, -actor.turnRate * 0.09 + bankRoll * 0.18, 130, 8.5, dt, 0.65);
    stepSpring(tailPitchSpring, brakeTilt * 0.26 - accelNorm * 0.18, 145, 9.5, dt, 0.55);
    stepSpring(landSpring, 0, 190, 11.5, dt, 0.85);
    const calm = actor.clip === 'idle' || actor.clip === 'sit';
    blinkValue = actor.clip === 'sleep' ? 0 : blink.advance(dt, calm);
    if (calm && actor.speed < 5 * scale && actor.lift <= 0) {
      tailShakeTimer += dt;
      if (tailShakeTimer >= nextTailShake + 0.36) {
        tailShakeTimer = 0;
        nextTailShake = 3.5 + random() * 5.5;
      }
      nextHeadCock -= dt;
      if (nextHeadCock <= 0) {
        nextHeadCock = 2.4 + random() * 3.8;
        headCockTarget = random() < 0.45 ? 0 : (random() < 0.5 ? 1 : -1) * (0.08 + random() * 0.11);
      }
    } else {
      headCockTarget = 0;
    }
    headCock = mix(headCock, headCockTarget, follow(6, dt));
    if (!active) return;
    const error = wrapAngle(heading - actor.yaw);
    gaze = mix(gaze, clamp(error, -0.56, 0.56), follow(9, dt));
    const runningStraight = actor.speed > 110 * scale && Math.abs(error) < 0.48;
    flightRunUp = runningStraight ? flightRunUp + dt : 0;
    if (actor.mode === 'fly') {
      if (dist < 70 * scale && !runningStraight) {
        actor.mode = 'follow';
      } else if (dist > 105 * scale && flightRunUp >= 0.14 && actor.clip === 'run') {
        takeOff();
        return;
      }
    }
    if (playing && world.dragId === null) {
      if (peck) {
        const impact = animal.clips.peck.duration * 0.48;
        if (previous < impact && actor.clipTime >= impact && (shot ? shot.ready : dist < 70 * scale)) {
          hitBall(toy, world, actor, shot?.power ?? (0.62 + random() * 0.27), random, shot?.aim);
          if (!world.managedBallInterest) actor.ballInterest = Math.max(0, actor.ballInterest - 0.06);
        }
      } else if (!shot && (actor.mode === 'tennis' || world.allowIdleBallPlay !== false)
                 && dist > 82 * scale && dist < 245 * scale && flightRunUp >= 0.08 &&
                 simTime >= nextFlight && Math.hypot(toy.vx, toy.vy) < 400 * scale) {
        // Consume even a skipped chance so the next frame cannot retry it.
        const eager = actor.ballInterest >= 0.7;
        nextFlight = simTime + (eager ? 1.2 : 2.8);
        const fly = eager ? random() < 0.6 + 0.35 * clinginess(traits) : flyOnNextChance;
        flyOnNextChance = !flyOnNextChance;
        if (fly) {
          takeOff();
          return;
        }
      } else if ((shot ? shot.ready && Math.abs(error) < 0.48 : dist < 49 * scale && (Math.abs(error) < 0.75 || dist < 12))
                 && simTime - lastHit > 0.7) {
        lastHit = simTime;
        actor.speed = 0;
        player.play('peck', 0.09);
        return;
      }
    }
    if (peck) return;
    const speed = actor.speed / maxWalk;
    const desired = smoothstep(0.88, 1.55, speed) + smoothstep(1.55, 2.52, speed);
    gait = mix(gait, desired, follow(14, dt));
    const i = gait < 1 ? 0 : 1;
    const length = mix(strides[i].stride, strides[i + 1].stride, gait - i);
    phase = frac(phase + Math.hypot(actor.x - x, actor.y - y) / (scale * length));
    if (actor.speed > 5 * scale) {
      actor.restTime = 0;
      player.play(gaits[Math.round(gait)], 0.14);
    } else {
      actor.restTime += dt;
      const t = actor.restTime;
      if (!playing && !actor.returning && actor.mode === 'follow' && t < 20 && t >= actor.nextIdleAct && actor.quirkCooldown <= 0) {
        actor.nextIdleAct = t + 3.8 + random() * 4.2;
        const canBall = world.allowIdleBallPlay !== false && world.dragId === null && actor.ballInterest >= ballThreshold + 0.18;
        const wQuack = traits ? traits.talkative * 1.37 : 0.85;
        const wFlap = traits ? traits.playful * 0.81 : 0.55;
        const wBall = canBall ? 0.80 : 0;
        const pick = random() * (wQuack + wFlap + wBall);
        if (pick < wQuack) {
          actor.quirkCooldown = 3.5 + random() * 3.0;
          actor.quackTime = 0;
        } else if (pick < wQuack + wFlap) {
          actor.quirkCooldown = 5.0 + random() * 3.5;
          const emote = random() < 0.5 ? 'flap' : 'dance';
          actor.autoEmoteTimer = animal.clips[emote].duration * (emote === 'flap' ? 2 : 1);
          player.play(emote, 0.18);
          return;
        } else if (canBall) {
          actor.autoPlay = true;
          actor.homeX = actor.x;
          actor.homeY = actor.y;
          actor.restTime = 0;
          actor.quirkCooldown = 3;
          if (Math.abs(toy.vx) < 20) toy.vx = toy.x > actor.x ? -75 : 75;
          player.play('idle', 0.14);
          return;
        }
      }
      const sleepAt = traits ? mix(32, 18, traits.lazy) : 24;
      const sitAt = traits ? mix(12, 6, traits.lazy) : 9;
      const rest = t > sleepAt ? 'sleep' : t > sitAt ? 'sit' : t > 5 && t < 6.85 ? 'wag' : 'idle';
      player.play(playing ? 'idle' : rest, 0.26);
    }
  }

  function evaluate(dt = 0) {
    let pose = player.current();
    pose.root.yaw = wrapAngle(pose.root.yaw + actor.yaw);
    const canLook = actor.clip === 'idle' || gaits.includes(actor.clip);
    pose = gazePose.apply(animal, pose, dt, canLook ? 'gaze' : null, base => {
      base.head.yaw += gaze;
      return base;
    });
    // Secondary dynamics: turn lead, body banking, brake dip, landing squash & wing/tail spring follow-through.
    if (actor.clip !== 'sleep' && actor.lift <= 0.01) {
      const loco = canLook ? 1 : 0;
      if (loco) {
        pose.body.roll += bankRoll * 0.14;
        pose.head.yaw += turnLead * 0.45;
        pose.head.roll += turnLead * 0.16 + headCock;
        pose.body.pitch += brakeTilt * 0.14;
        pose.body.y -= brakeTilt * 1.8;
        pose.head.pitch -= brakeTilt * 0.08;
      }
      if (Math.abs(landSpring.value) > 0.005) {
        pose.body.y += landSpring.value * 5.2;
        pose.head.y += landSpring.value * 2.8;
        pose.head.pitch -= landSpring.value * 0.14;
      }
      if (actor.clip !== 'fly' && actor.clip !== 'flap') {
        const wFlare = wingSpring.value;
        pose.leftWing.roll += wFlare * 0.55;
        pose.rightWing.roll -= wFlare * 0.55;
      }
      pose.tail.yaw += tailSpring.value * 0.55;
      pose.tail.pitch += tailPitchSpring.value * 0.45;
      // Quick signature duck tail-feather shake during calm idle/sit.
      if ((actor.clip === 'idle' || actor.clip === 'sit') && tailShakeTimer >= nextTailShake) {
        const u = clamp((tailShakeTimer - nextTailShake) / 0.36);
        const env = bump(u, 0.45, 0.45);
        pose.tail.yaw += Math.sin(u * TAU * 4.5) * 0.52 * env;
        pose.body.roll += Math.sin(u * TAU * 4.5) * 0.045 * env;
      }
      if (blinkValue > 0.01) pose.face.blink = Math.max(pose.face.blink, blinkValue);
    }
    // Airborne tuck & speed-reactive wing flutter while grabbed (duck feet stay tucked, never droop like cat legs).
    if (actor.lift > 0.01) {
      const air = smoothstep(0, 16, actor.lift);
      const cy = Math.cos(actor.yaw), sy = Math.sin(actor.yaw);
      const swFwd = actor.swingX * sy + actor.swingZ * cy;
      const swSide = actor.swingX * cy - actor.swingZ * sy;
      const energy = clamp((actor.flapSpeed - 14) / 26, 0, 1);
      pose.root.y += actor.lift;
      pose.body.y += 2.2 * air;
      pose.body.roll += swSide * 0.22 * air;
      pose.body.pitch += swFwd * 0.14 * air;
      pose.head.y -= 4.2 * air;
      pose.head.pitch += 0.26 * air;
      pose.tail.yaw += swSide * 0.55 * air;
      const kick = Math.sin(actor.flapPhase * 0.85) * (0.22 + 0.16 * energy) * air;
      pose.leftFoot.y = mix(pose.leftFoot.y, 2.5, air);
      pose.rightFoot.y = mix(pose.rightFoot.y, 2.5, air);
      pose.leftFoot.z += swFwd * 5 * air + kick * 8;
      pose.rightFoot.z += swFwd * 5 * air - kick * 8;
      pose.leftFoot.pitch = mix(pose.leftFoot.pitch, -0.25 + kick, air);
      pose.rightFoot.pitch = mix(pose.rightFoot.pitch, -0.25 - kick, air);
      const amp = 0.45 + 0.45 * energy;
      const flutter = -0.2 + amp * Math.sin(actor.flapPhase);
      wings(pose, mix(-1.1, flutter, air), 2.5 * energy * air);
    }
    // Head-only additive quack overlay
    if (actor.quackTime >= 0 && actor.clip !== 'quack') {
      const q = clamp(actor.quackTime / animal.clips.quack.duration);
      const call = bump(q, 0.28, 0.2) + 0.8 * bump(q, 0.61, 0.16);
      pose.face.open = Math.max(pose.face.open, call);
      pose.head.pitch -= 0.26 * call;
      pose.head.y += 2.2 * call;
      pose.fx.quack = Math.max(pose.fx.quack, win(q, 0.16, 0.82, 0.10));
      pose.fx.phase = q;
    }
    return pose;
  }

  return {actor, selectMode, grab, drag, drop, update, evaluate, point, resetFeet: () => player.feet.reset()};
}

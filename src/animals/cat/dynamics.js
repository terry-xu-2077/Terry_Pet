import { WALK_CFG, RUN_CFG } from './locomotion.js';
import { TAIL_BONES } from './skeleton.js';
import { DEG, TAU, clamp, mix, smoothstep, ramp, frac, wrapAngle, follow, bump, win, hold4 } from '../../engine/math.js';
const {sin, cos, abs, min, max} = Math;

export function updateDynamics(cat, dt, {random, scale, moved, prevSpeed, maxWalk, maxTurn, yawErr, isSwiping, target, heading, isSleeping}) {
  // PawCursor liquid-cat secondary dynamics: wave-turn lead, tail spring rudder, brake dip & ear spring!
  const decel = max(0, (prevSpeed - cat.speed) / max(dt, 0.001));
  cat.brakeTilt = mix(cat.brakeTilt, clamp(decel / (1850 * scale), 0, 1), follow(12, dt));
  cat.bankRoll  = mix(cat.bankRoll, clamp(cat.turnRate / maxTurn, -1, 1), follow(10, dt));
  const wantLead = clamp(yawErr * 0.45 + cat.turnRate * 0.04, -0.52, 0.52) * ramp(abs(cat.turnRate) + abs(yawErr) * 2, 0.25, 1.8);
  cat.turnLead = mix(cat.turnLead, wantLead, follow(14, dt));

  // Multi-segment coupled elastic tail chain (6 bones: stiff base -> supple, bouncy whip tip!)
  cat.tailTime = (cat.tailTime || 0) + dt;
  const accel = (cat.speed - cat.prevSpeed) / max(0.008, dt);
  const accelNorm = clamp(accel / (1400 * max(0.4, scale)), -1, 1);
  const speedRatio = clamp(cat.speed / max(1, maxWalk * 2.0), 0, 1);
  const gaitBounce = speedRatio * sin(cat.gaitPhase * 2 * TAU) * (0.14 + 0.16 * cat.gaitMix);
  const swipeKick = isSwiping && cat.clipTime < 0.08 ? 0.28 : 0;

  // Gentle organic secondary tail-tip sway even during calm idle/sit/walk
  const calmLife = isSleeping ? 0 : (0.045 + 0.04 * (cat.personality?.playful ?? 0.5));
  const idleWave = calmLife * (sin(cat.tailTime * 2.15) + 0.45 * sin(cat.tailTime * 3.7 + 1.1));

  // Base impulses entering segment 0
  const baseSideDrive = -cat.turnRate * 0.095 + cat.bankRoll * 0.12;
  const baseUpDrive = -accelNorm * 0.26 + cat.brakeTilt * 0.24 + gaitBounce + swipeKick;

  const sideArr = cat.tailChainSide;
  const sideVel = cat.tailChainSideVel;
  const upArr = cat.tailChainUp;
  const upVel = cat.tailChainUpVel;

  // Sub-step spring integration for rock-solid stability even at low frame rates
  const subSteps = dt > 0.025 ? 2 : 1;
  const h = dt / subSteps;
  for (let s = 0; s < subSteps; s++) {
    for (let b = 0; b < TAIL_BONES; b++) {
      const fracB = b / max(1, TAIL_BONES - 1);
      // Stiffness & damping taper from base (firm) to tip (supple, underdamped elastic bounce)
      const k = mix(205, 72, fracB);
      const c = mix(14.5, 5.0, fracB);

      // Wave propagation: each bone follows its parent with slight amplification & phase lag
      const tipSway = fracB * fracB * idleWave;
      const targetSide = b === 0 ? baseSideDrive : sideArr[b - 1] * 1.10 + tipSway;
      const targetUp = b === 0 ? baseUpDrive : upArr[b - 1] * 1.06 + fracB * 0.03 * sin(cat.tailTime * 1.6);

      sideVel[b] += ((targetSide - sideArr[b]) * k - sideVel[b] * c) * h;
      sideArr[b] = clamp(sideArr[b] + sideVel[b] * h, -0.58, 0.58);

      upVel[b] += ((targetUp - upArr[b]) * k - upVel[b] * c) * h;
      upArr[b] = clamp(upArr[b] + upVel[b] * h, -0.42, 0.42);
    }
  }

  // Keep legacy scalar tailSpring synced for compatibility
  cat.tailSpring = clamp(-sideArr[1] * 1.4, -0.75, 0.75);

  const accelImp = clamp(accel * 0.00035, -0.25, 0.25) + (isSwiping && cat.clipTime < 0.05 ? 0.22 : 0);
  cat.prevSpeed = cat.speed;
  cat.earVel += ((-cat.earSpring) * 220 - cat.earVel * 15 + accelImp * 38) * dt;
  cat.earSpring = clamp(cat.earSpring + cat.earVel * dt, -0.32, 0.32);

  // Organic irregular blinks (normal / double / affectionate slow-blink) & independent ear flicks
  cat.blinkTimer += dt;
  if (cat.blinkTimer >= cat.nextBlink + cat.blinkDur) {
    cat.blinkTimer = 0;
    cat.nextBlink = 2.2 + random() * 4.2;
    const r = random();
    if ((cat.clip === 'idle' || cat.clip === 'sit') && r < 0.16) { cat.blinkKind = 2; cat.blinkDur = 0.68; }
    else if (r < 0.30) { cat.blinkKind = 1; cat.blinkDur = 0.34; }
    else { cat.blinkKind = 0; cat.blinkDur = 0.17; }
  }
  cat.twitchTimer += dt;
  if (cat.twitchTimer >= cat.nextTwitch + 0.25) {
    cat.twitchTimer = 0;
    cat.nextTwitch = 3.2 + random() * 5.2;
    cat.twitchSide = random() < 0.5 ? 1 : -1;
  }

  // Head gaze tracks cursor before body turns
  const gazeTarget = target && !isSleeping ? clamp(wrapAngle(heading - cat.yaw), -0.65, 0.65) : 0;
  cat.lookYaw = mix(cat.lookYaw, gazeTarget, follow(12, dt));

  // Smooth continuous Walk -> Trot -> Gallop blendspace
  const targetMix = smoothstep(maxWalk * 0.85, maxWalk * 2.1, cat.speed);
  cat.gaitMix = mix(cat.gaitMix, targetMix, follow(targetMix > cat.gaitMix ? 7 : 6, dt));
  const stridePx = mix(WALK_CFG.stride, RUN_CFG.stride, cat.gaitMix) * scale * (1 - 0.22 * cos(cat.yaw) ** 2);
  if (moved > 0.01) cat.gaitPhase = frac(cat.gaitPhase + moved / max(10, stridePx));

  // Pendulum inertia for dangling limbs and tail while scruff-carried or dropping.
  const ax = clamp((cat.travelVx - cat.prevVx) / max(0.016, dt), -2400, 2400);
  const az = clamp((cat.travelVz - cat.prevVz) / max(0.016, dt), -2400, 2400);
  cat.prevVx = cat.travelVx;
  cat.prevVz = cat.travelVz;
  if (cat.grabbed || cat.lift > 0.5) {
    cat.swingVx += (-ax * 0.018 - cat.travelVx * 0.065 - cat.swingX * 54 - cat.swingVx * 6.5) * dt;
    cat.swingVz += (-az * 0.018 - cat.travelVz * 0.065 - cat.swingZ * 54 - cat.swingVz * 6.5) * dt;
    cat.swingX = clamp(cat.swingX + cat.swingVx * dt, -1.25, 1.25);
    cat.swingZ = clamp(cat.swingZ + cat.swingVz * dt, -1.25, 1.25);
    cat.tailSwingVx += (-ax * 0.024 - cat.travelVx * 0.085 - cat.tailSwingX * 32 - cat.tailSwingVx * 4.6) * dt;
    cat.tailSwingX = clamp(cat.tailSwingX + cat.tailSwingVx * dt, -1.4, 1.4);
  } else {
    const dec = follow(12, dt);
    cat.swingX = mix(cat.swingX, 0, dec);
    cat.swingZ = mix(cat.swingZ, 0, dec);
    cat.tailSwingX = mix(cat.tailSwingX, 0, dec);
    cat.swingVx *= 0.8; cat.swingVz *= 0.8; cat.tailSwingVx *= 0.8;
  }
}

export function applyDynamics(cat, p, footwork, scale, dt) {
  const locoInf = (cat.clip === 'walk' || cat.clip === 'run' || cat.clip === 'idle') ? 1 : 0;

  // Wave-turn propagation (PawCursor Sway): head leads -> chest follows -> hips trail -> tail counter-steers!
  if (locoInf > 0) {
    p.pelvis.x -= 1.1 * cat.turnLead;
    p.chest.x  += 1.6 * cat.turnLead;
    p.head.x   += 3.2 * cat.turnLead;
    p.pelvis.roll += 5 * DEG * cat.turnLead;
    p.chest.roll  -= 7 * DEG * cat.turnLead;
    p.chest.y -= cat.brakeTilt * 2.6;
    p.head.pitch += cat.brakeTilt * 7 * DEG;
    p.legFL.z += cat.brakeTilt * 3.5;
    p.legFR.z += cat.brakeTilt * 3.5;
    p.tail.lift += cat.brakeTilt * 10 * DEG;
  }

  // Apply 6-bone elastic tail chain (full elasticity when active, gentle during sit/pet, off when sleeping)
  const tailFlexScale =
    (cat.clip === 'sleep' || cat.clip === 'lieDown' || cat.clip === 'spinFall') ? 0
    : (cat.clip === 'roll' || cat.clip === 'stretch') ? 0.35
    : (cat.clip === 'sit' || cat.clip === 'pet') ? 0.65
    : 1.0;
  if (tailFlexScale > 0 && cat.tailChainSide) {
    p.tail.flexSide = cat.tailChainSide.map(v => v * tailFlexScale);
    p.tail.flexUp = cat.tailChainUp.map(v => v * tailFlexScale);
  }

  // Only use world-space footwork settling while completely stationary in idle (never override or fight walk/run or transitions!)
  const quietIdle = cat.clip === 'idle' && cat.blend >= 0.99 && !cat.following && !cat.grabbed && cat.lift <= 0.5 && cat.speed < 2 * scale;
  const invScale = 1 / max(0.35, scale);
  footwork.plant(
    p, cat.x * invScale, cat.y * invScale,
    wrapAngle(p.root.yaw + cat.yaw),
    cat.travelVx, cat.travelVz, cat.turnRate, dt, !quietIdle
  );

  // Scruff-carry airborne dangle: naturally drooping limbs & tail swinging with drag inertia.
  if (cat.lift > 0.01) {
    const air = smoothstep(0, 18, cat.lift);
    const cy = cos(cat.yaw), sy = sin(cat.yaw);
    const swFwd = cat.swingX * sy + cat.swingZ * cy;
    const swSide = cat.swingX * cy - cat.swingZ * sy;
    const tailSide = cat.tailSwingX * cy - cat.swingZ * sy;
    p.root.y += cat.lift;
    p.root.roll += swSide * 13 * DEG * air;
    p.root.pitch += swFwd * 8 * DEG * air;
    p.chest.y = mix(p.chest.y, 30.8, air);
    p.pelvis.y = mix(p.pelvis.y, 16.0, air);
    p.pelvis.z = mix(p.pelvis.z, -12.0, air);
    p.head.y = mix(p.head.y, 38.2, air);
    p.head.z = mix(p.head.z, 21.8, air);
    p.head.pitch += 18 * DEG * air;
    p.shadow.alpha = mix(p.shadow.alpha, 0.42, air);
    for (const [name, fy, fz, sx, sz, curl] of [
      ['legFL', -7.0, 13.5, 13, 12, 0.72], ['legFR', -7.0, 13.5, 13, 12, 0.72],
      ['legBL', -11.5, -11.5, 16, 15, 0.80], ['legBR', -11.5, -11.5, 16, 15, 0.80]
    ]) {
      const leg = p[name];
      leg.y = mix(leg.y, fy, air);
      leg.z = mix(leg.z, fz, air) + swFwd * sz * air;
      leg.x += swSide * sx * air;
      leg.curl = mix(leg.curl || 0, curl, air);
    }
    p.tail.ground = mix(p.tail.ground, 0, air);
    p.tail.lift = mix(p.tail.lift, -66 * DEG, air);
    p.tail.curlUp = mix(p.tail.curlUp, 14 * DEG, air);
    p.tail.side += tailSide * 38 * DEG * air;
    p.tail.curlSide += tailSide * 54 * DEG * air;
  }

  // World yaw, bank, gaze, ear spring & organic blinks/twitches
  p.root.yaw = wrapAngle(p.root.yaw + cat.yaw);
  p.root.roll += cat.bankRoll * 6 * DEG * locoInf;

  const isBusy = cat.clip === 'sleep' || cat.clip === 'lieDown' || cat.clip === 'spinFall' || cat.clip === 'roll';
  if (!isBusy) {
    p.head.yaw = wrapAngle(p.head.yaw + cat.lookYaw * 0.72);
    p.eyes.lookX = clamp(cat.lookYaw * 1.15, -1, 1);
    p.earL.pitch += cat.earSpring;
    p.earR.pitch += cat.earSpring;

    if (cat.twitchTimer >= cat.nextTwitch) {
      const tu = clamp((cat.twitchTimer - cat.nextTwitch) / 0.25);
      const fl = bump(tu, 0.45, 0.45) * 18 * DEG;
      if (cat.twitchSide > 0) { p.earL.splay += fl; p.earL.pitch += fl * 0.5; }
      else { p.earR.splay += fl; p.earR.pitch += fl * 0.5; }
    }
    if (cat.clip !== 'pet' && cat.meowTime < 0 && p.eyes.open > 0.6 && p.eyes.happy < 0.3 && cat.blinkTimer >= cat.nextBlink) {
      const bu = clamp((cat.blinkTimer - cat.nextBlink) / max(0.08, cat.blinkDur));
      const dip = cat.blinkKind === 1 ? max(bump(bu, 0.24, 0.22), bump(bu, 0.76, 0.22))
                : cat.blinkKind === 2 ? hold4(bu, 0, 0.35, 0.65, 1)
                : bump(bu, 0.48, 0.48);
      p.eyes.open = min(p.eyes.open, 1 - 0.95 * dip);
      if (cat.blinkKind === 2) p.eyes.happy = max(p.eyes.happy, 0.45 * dip);
    }

    // Head-only additive meow overlay: layers cleanly onto sit, walk, stretch, idle, etc. without interrupting body pose.
    if (cat.meowTime >= 0 && cat.clip !== 'meow') {
      const q = clamp(cat.meowTime / 1.1);
      const inhale = bump(q, 0.12, 0.12);
      const call = hold4(q, 0.14, 0.30, 0.62, 0.84);
      p.head.y += 2.2 * call - 0.8 * inhale;
      p.head.pitch += 4 * DEG * inhale - 14 * DEG * call;
      p.head.roll += 4 * DEG * call;
      p.earL.splay += 10 * DEG * call;
      p.earR.splay += 10 * DEG * call;
      p.eyes.open = mix(p.eyes.open, 0.2, call);
      p.eyes.happy = max(p.eyes.happy, 0.9 * call);
      p.mouth.open = max(p.mouth.open, 0.9 * call);
      p.mouth.blush = max(p.mouth.blush, 0.5 * call);
      p.fx.meow = max(p.fx.meow, win(q, 0.22, 0.78, 0.10));
      p.fx.phase = q;
    }
  }
  return p;
}

import {createPose} from '../../engine/pose.js';
import {bump, clamp, cosC, mix, sinC, smoothstep, win, TAU, DEG} from '../../engine/math.js';
import {walkFoot, runFoot} from '../../engine/gait.js';
import {grabTime, pullTime, pickupDuration, strikePhase} from '../../toys/ball.js';

export const sides = [['left', 1], ['right', -1]];

// Articulated mammal/rodent pose: independent pelvis, chest, and head + tucked paws.
export const hamsterPose = createPose({
  root: {x:0, y:0, z:0, yaw:0, pitch:0, roll:0, pivotY:0, squash:1},
  pelvis: {x:0, y:17.5, z:-2.5, yaw:0, pitch:0, roll:0},
  chest: {x:0, y:29.5, z:1.6, yaw:0, pitch:0, roll:0},
  head: {x:0, y:40.2, z:5.0, yaw:0, pitch:0.04, roll:0},
  face: {blink:0, puff:0, open:0, earFold:0, blush:0.45},
  leftHand: {x:5.8, y:22.2, z:16.5}, rightHand: {x:-5.8, y:22.2, z:16.5},
  leftFoot: {x:10.2, y:0, z:5.6}, rightFoot: {x:-10.2, y:0, z:5.6},
  fx: {phase:0, zzz:0, squeak:0, seed:0}
}, ['root.yaw', 'root.roll', 'head.yaw']);

// Soft upright pear posture with breathing wave travelling pelvis -> chest -> head.
function idle(q) {
  const p = hamsterPose.rest();
  const br = 0.5 - 0.5 * cosC(2 * q);
  const lag = 0.5 - 0.5 * cosC(2 * q - 0.10);
  const sway = sinC(q);
  p.root.squash = 1 + 0.025 * br;
  p.pelvis.y += 0.45 * br;
  p.pelvis.x = 0.45 * sway;
  p.chest.y += 0.95 * br;
  p.chest.x = 0.70 * sinC(q - 0.06);
  p.chest.roll = 0.028 * sinC(q - 0.06);
  p.head.y += 1.15 * lag;
  p.head.x = 0.85 * sinC(q - 0.12);
  p.head.pitch += 0.032 * sinC(2 * q - 0.14);
  p.head.yaw += 0.075 * sinC(q - 0.18);
  p.head.roll += 0.04 * sinC(q - 0.12);
  p.face.blink = bump(q, 0.72, 0.035);
  p.face.puff = 0.07 * lag;
  p.face.earFold = 0.04 * sinC(2 * q - 0.22);
  p.leftHand.y += 0.70 * lag;
  p.rightHand.y += 0.70 * lag;
  return p;
}

function sit(q) {
  const p = idle(q);
  const br = 0.5 - 0.5 * cosC(2 * q);
  p.root.squash = 0.95 + 0.03 * br;
  p.pelvis.y -= 1.8;
  p.pelvis.z -= 0.8;
  p.chest.y -= 2.4;
  p.chest.z += 0.6;
  p.head.y -= 2.6;
  p.head.z += 1.0;
  p.head.pitch += 0.06;
  for (const [side, d] of sides) {
    p[side + 'Foot'].x = d * 11.2;
    p[side + 'Foot'].z = 9.0;
    p[side + 'Hand'].x = d * 5.6;
    p[side + 'Hand'].y = 19.8 + 0.6 * br;
    p[side + 'Hand'].z = 16.8;
  }
  return p;
}

// Low, light 4-beat rodent scurry: spine unfolds horizontally, elbows & knees pump cleanly underneath!
export const WALK_STRIDE = 34;
const WALK_OFF = {leftFoot: 0.00, leftHand: 0.25, rightFoot: 0.50, rightHand: 0.75};

export function walk(q) {
  const p = hamsterPose.rest();
  const pelBob = cosC(2 * q - 0.55);
  const chBob = cosC(2 * q - 0.95);
  const hdBob = cosC(2 * q - 1.15);
  const pelSway = cosC(q - 0.28);
  const chSway = cosC(q - 0.52);

  p.root.squash = 1 + 0.022 * cosC(2 * q - 0.3);
  p.pelvis = {x: 1.3 * pelSway, y: 15.2 + 1.15 * pelBob, z: -10.2 + 0.8 * cosC(2 * q - 0.4), yaw: 0, pitch: 0.10, roll: 0.065 * pelSway};
  p.chest  = {x: 1.0 * chSway,  y: 16.6 + 1.20 * chBob,  z:   7.4 + 0.8 * cosC(2 * q - 0.85), yaw: 0, pitch: 0.06, roll: 0.055 * chSway};
  p.head   = {x: 0.8 * cosC(q - 0.62), y: 23.2 + 1.0 * hdBob, z: 18.2 + 0.9 * cosC(2 * q - 0.25),
    yaw: 0.08 * sinC(q - 0.14), pitch: 0.04 + 0.055 * cosC(2 * q - 0.4), roll: -0.045 * chSway};
  p.face.earFold = 0.14 + 0.07 * cosC(2 * q - 0.7);

  for (const [side, d] of sides) {
    const f = walkFoot(q - WALK_OFF[side + 'Hand'], WALK_STRIDE, 0.56, 5.2);
    const b = walkFoot(q - WALK_OFF[side + 'Foot'], WALK_STRIDE, 0.56, 4.6);
    // Tucked under-body mammal tracks with balanced front & hind pink paws
    p[side + 'Hand'] = {x: d * (7.8 - 0.8 * f.swing), y: f.y, z: 16.5 + f.z};
    p[side + 'Foot'] = {x: d * (9.0 - 0.6 * b.swing), y: b.y, z: -13.5 + b.z};
  }
  return p;
}

// Fast darting hamster sprint: flexible spine gathers & extends low to the ground!
export const RUN_STRIDE = 72;
const RUN_OFF = {leftFoot: 0.92, rightFoot: 0.02, rightHand: 0.44, leftHand: 0.54};

export function run(q, fast = true) {
  const p = hamsterPose.rest();
  const stretch = cosC(q - 0.36);
  const ext = Math.pow(Math.max(0, cosC(q - 0.36)), 1.5);
  const gath = Math.pow(Math.max(0, cosC(q - 0.85)), 1.8);
  const k = fast ? 1 : 0.72;

  // Low, skimming rodent dart (barely lifts off ground, super flexible spine!)
  p.root.y = (3.4 * ext + 1.2 * gath) * k;
  p.root.squash = 1 - 0.055 * stretch * k + 0.05 * gath * k;
  p.pelvis = {
    x: 0.8 * sinC(q) * k,
    y: 14.8 + (2.6 * ext + 2.4 * gath + 1.4 * cosC(q - 0.68)) * k,
    z: -11.2 - 4.4 * stretch * k,
    yaw: 0, pitch: 0.08, roll: 0.05 * sinC(q) * k
  };
  p.chest = {
    x: 0.6 * sinC(q - 0.12) * k,
    y: 16.0 + (2.8 * ext + 1.6 * gath + 1.8 * cosC(q - 0.22)) * k,
    z: 8.6 + 4.4 * stretch * k,
    yaw: 0, pitch: 0.04, roll: -0.05 * sinC(q - 0.12) * k
  };
  p.head = {
    x: 0,
    y: 22.0 + (2.2 * ext + 1.0 * gath + 1.2 * cosC(q - 0.32)) * k,
    z: 20.0 + 4.6 * stretch * k,
    yaw: 0,
    pitch: 0.06 - 0.08 * cosC(q - 0.38) * k,
    roll: 0
  };
  p.face.earFold = (fast ? 0.38 : 0.24) + 0.14 * cosC(q - 0.56) * k;

  for (const [side, d] of sides) {
    const f = runFoot(q - RUN_OFF[side + 'Hand'], fast ? 29.5 : 24.5, fast ? 7.5 : 8.2, 0.30, fast ? 6.2 : 4.8, true);
    const b = runFoot(q - RUN_OFF[side + 'Foot'], fast ? -6.0 : -5.5, fast ? -25.5 : -21.0, 0.30, fast ? 5.6 : 4.4, false);
    p[side + 'Hand'] = {x: d * 7.8, y: f.y + 2.2 * ext * k, z: f.z};
    p[side + 'Foot'] = {x: d * 9.2, y: b.y + 2.4 * ext * k, z: b.z};
  }
  return p;
}

export function evalLocomotion(gallop, q) {
  const g = smoothstep(0, 1, clamp(gallop));
  if (g <= 0.001) return walk(q);
  if (g >= 0.999) return run(q, true);
  return hamsterPose.lerp(walk(q), run(q, true), g);
}

// Quick, cute ground-level nose-and-paw nudge!
function tap(q) {
  const p = hamsterPose.rest();
  const wind = bump(q, strikePhase * 0.42, 0.15);
  const lunge = bump(q, strikePhase, 0.22);
  const rebound = bump(q, strikePhase + 0.24, 0.14);
  p.root.squash = 1 + 0.06 * wind - 0.10 * lunge + 0.05 * rebound;
  p.pelvis.z += -2.5 * wind + 2.5 * lunge;
  p.chest.z += -3.5 * wind + 9.5 * lunge - 1.2 * rebound;
  p.chest.y += 1.8 * wind - 5.2 * lunge + 1.2 * rebound;
  p.head.z += -4.0 * wind + 12.0 * lunge - 1.5 * rebound;
  p.head.y += 2.0 * wind - 7.0 * lunge + 1.2 * rebound;
  p.head.pitch += -0.10 * wind + 0.16 * lunge;
  p.face.earFold = 0.28 * lunge;
  p.face.puff = 0.22 * lunge;
  for (const [side, d] of sides) {
    p[side + 'Hand'].x = d * (6.0 + 2.0 * wind - 1.2 * lunge);
    p[side + 'Hand'].y = 22.2 + 4.5 * wind - 10.5 * lunge;
    p[side + 'Hand'].z = 16.5 - 2.0 * wind + 15.5 * lunge;
  }
  return p;
}

function pickup(q) {
  const p = hamsterPose.rest();
  const t = q * pickupDuration;
  const dip = smoothstep(0, grabTime, t) * (1 - smoothstep(grabTime, pullTime, t));
  p.chest.y -= 6.5 * dip;
  p.chest.z += 5.5 * dip;
  p.head.y -= 8.5 * dip;
  p.head.z += 7.5 * dip;
  p.head.pitch += 0.36 * dip;
  p.root.squash = 1 - 0.08 * dip;
  for (const [side, d] of sides) {
    p[side + 'Hand'].x = d * (6.2 - 1.4 * dip);
    p[side + 'Hand'].y = 22.2 - 12.0 * dip;
    p[side + 'Hand'].z = 16.5 + 10.5 * dip;
  }
  return p;
}

function nibble(q) {
  const p = sit(q);
  const chew = 0.5 + 0.5 * sinC(q * 6);
  const bob = sinC(q * 3);
  p.fx.seed = 1;
  p.root.squash = 0.96 + 0.025 * chew;
  p.chest.z += 1.4;
  p.head.pitch = 0.24 + 0.085 * chew;
  p.head.y -= 1.4 + 0.55 * chew;
  p.head.z += 2.2;
  p.face.puff = 0.40 + 0.24 * chew;
  p.face.blush = 0.72;
  p.face.open = 0.30 * chew;
  p.face.blink = bump(q, 0.45, 0.08);
  for (const [side, d] of sides) {
    p[side + 'Hand'].x = d * (5.6 + 0.5 * chew);
    p[side + 'Hand'].y = 24.2 + 1.0 * bob;
    p[side + 'Hand'].z = 22.8 + 0.6 * chew;
  }
  return p;
}

// Plant both feet, close the paws at bowl height, then lift the seed to the mouth.
function gather(q) {
  const reach = smoothstep(0.04,0.46,q);
  const lift = smoothstep(0.54,0.98,q);
  const dip = reach*(1-lift);
  const p = hamsterPose.lerp(hamsterPose.rest(),nibble(0),lift);
  p.pelvis.y -= 2.7*dip;
  p.pelvis.z -= 2*dip;
  p.chest.y -= 10*dip;
  p.chest.z += 9*dip;
  p.chest.pitch += 0.21*dip;
  p.head.y -= 15*dip;
  p.head.z += 13*dip;
  p.head.pitch += 0.55*dip;
  p.face.earFold = 0.32*dip;
  p.face.blink = bump(q,0.46,0.055);
  p.fx.seed = smoothstep(0.46,0.51,q);
  for (const [side,d] of sides) {
    const hand = p[side+'Hand'];
    hand.x = mix(hand.x,d*(7.3-2.8*smoothstep(0.32,0.49,q)),dip);
    hand.y = mix(hand.y,5.2,dip);
    hand.z = mix(hand.z,29,dip) + 4*Math.sin(Math.PI*lift);
  }
  return p;
}

function stuff(q) {
  const p = sit(q);
  const inhale = bump(q, 0.10, 0.08);
  const puff = win(q, 0.14, 0.86, 0.18);
  const bounce = 1 + 0.14 * bump(q, 0.26, 0.09);
  const rub = sinC(q * 4);
  p.root.squash = 0.95 - 0.06 * inhale + 0.07 * puff * bounce;
  p.face.puff = clamp(0.95 * puff * bounce, 0, 1.15);
  p.face.blush = 0.85 * puff + 0.45 * (1 - puff);
  p.face.blink = 0.65 * puff;
  p.head.roll = 0.11 * rub * puff;
  p.head.pitch = 0.08 * inhale - 0.08 * puff;
  for (const [side, d] of sides) {
    p[side + 'Hand'].x = d * (12.0 - 2.2 * Math.abs(rub) * puff);
    p[side + 'Hand'].y = 28.5 + 2.8 * d * rub * puff;
    p[side + 'Hand'].z = 17.5 + 2.0 * puff;
  }
  return p;
}

function squeak(q) {
  const p = idle(q);
  const prep = bump(q, 0.14, 0.10);
  const chirp = bump(q, 0.34, 0.22) + 0.78 * bump(q, 0.72, 0.16);
  p.root.squash = 1 - 0.09 * prep + 0.11 * chirp;
  p.chest.y += -1.8 * prep + 3.2 * chirp;
  p.head.y += -2.4 * prep + 4.4 * chirp;
  p.head.pitch += 0.10 * prep - 0.30 * chirp;
  p.face.puff = 0.36 * chirp;
  p.face.open = 0.88 * chirp;
  p.face.blush = 0.45 + 0.42 * chirp;
  p.face.earFold = -0.18 * chirp;
  p.fx.squeak = chirp;
  p.fx.phase = q;
  for (const [side, d] of sides) {
    p[side + 'Hand'].x = d * (5.8 + 2.6 * chirp);
    p[side + 'Hand'].y = 22.2 - 1.6 * prep + 5.2 * chirp;
    p[side + 'Hand'].z = 16.5 + 2.2 * chirp;
  }
  return p;
}

function wash(q) {
  const p = sit(q);
  const wipe = sinC(q * 3);
  const lift = win(q, 0.08, 0.92, 0.16);
  p.root.squash = 0.95 + 0.03 * wipe * lift;
  p.head.pitch = 0.22 * lift + 0.09 * wipe * lift;
  p.head.roll = 0.13 * sinC(q * 1.5) * lift;
  p.face.blink = 0.85 * lift;
  p.face.earFold = 0.24 * lift;
  p.face.blush = 0.68;
  for (const [side, d] of sides) {
    const cyc = sinC(q * 3 + (d > 0 ? 0 : 0.14));
    p[side + 'Hand'].x = d * (6.8 + 2.6 * Math.abs(cyc) * lift);
    p[side + 'Hand'].y = 28.5 + 4.2 * cyc * lift;
    p[side + 'Hand'].z = 19.8 - 1.5 * cyc * lift;
  }
  return p;
}

// Cat-style compact mochi ball forward/backward somersault!
export function rollPose(q, direction = -1, turns = 1) {
  const rest = hamsterPose.rest();
  const ball = hamsterPose.rest();
  const ang = TAU * q;
  const g = Math.pow(0.5 + 0.5 * Math.cos(ang - 130 * DEG), 1.5);
  ball.root.pivotY = 18;
  // Blend the final turn back to zero without unwinding the preceding rotations.
  ball.root.pitch = -direction * (q > turns - 0.5 ? ang - turns*TAU : ang);
  ball.root.y = 2.2 * g;
  ball.root.squash = 0.96;
  ball.pelvis = {x: 0, y: 15.5, z: -5.5, yaw: 0, pitch: 0.2, roll: 0};
  ball.chest = {x: 0, y: 21.5, z: 2.0, yaw: 0, pitch: 0.35, roll: 0};
  ball.head = {x: 0, y: 28.5, z: 8.5, yaw: 0, pitch: 0.45, roll: 0};
  ball.face.blink = 0.88;
  ball.face.earFold = 0.25 + 0.45 * g;
  ball.face.puff = 0.25;
  for (const [side, d] of sides) {
    ball[side + 'Hand'] = {x: d * 6.0, y: 16.0, z: 10.5};
    ball[side + 'Foot'] = {x: d * 8.5, y: 6.0, z: 1.5};
  }
  return hamsterPose.lerp(rest, ball, smoothstep(0, 0.15, q) * (1 - smoothstep(turns - 0.18, turns, q)));
}

// Cozy C-curled sleeping hamster ball!
function sleep(q) {
  const p = hamsterPose.rest();
  const breath = sinC(q);
  p.root.squash = 0.95 + 0.03 * breath;
  p.pelvis = {x: -2.2, y: 14.5 + 0.4 * breath, z: -8.5, yaw: 0, pitch: 0.15, roll: 0.22};
  p.chest  = {x:  1.4, y: 15.8 + 0.55 * breath, z:  4.8, yaw: 0.22, pitch: 0.18, roll: 0.26};
  p.head   = {x:  5.8, y: 16.4 + 0.4 * breath, z: 13.8, yaw: 0.58, pitch: 0.26, roll: 0.22};
  p.face.blink = 1;
  p.face.earFold = 0.45;
  p.face.puff = 0.16 + 0.08 * breath;
  p.fx.zzz = 0.85;
  p.fx.phase = q;
  p.leftHand  = {x:  5.8, y: 5.5, z: 14.5};
  p.rightHand = {x: -3.2, y: 5.5, z: 13.5};
  p.leftFoot  = {x:  7.8, y: 2.0, z: -3.5};
  p.rightFoot = {x: -9.5, y: 2.0, z: -4.5};
  return p;
}

function drink(q) {
  const p = sit(q);
  const sip = win(q, 0, 1, 0.25);
  p.root.squash = 0.95 + 0.03 * sinC(q * 4) * sip;
  p.chest.y -= 5.2 * sip;
  p.chest.z += 5.0 * sip;
  p.head.y -= 9.5 * sip;
  p.head.z += 8.0 * sip;
  p.head.pitch = 0.48 * sip + 0.09 * sinC(q * 4) * sip;
  p.face.puff = 0.20 * (1 + sinC(q * 4)) * sip;
  return p;
}

function beg(q) {
  const p = hamsterPose.rest();
  const bob = 0.5 + 0.5 * sinC(q * 2);
  const wave = sinC(q * 3.5);
  p.root.squash = 1.05 + 0.05 * bob;
  p.pelvis.y += 1.6 + 0.8 * bob;
  p.chest.y += 3.6 + 1.6 * bob;
  p.chest.z -= 1.2;
  p.head.y += 4.6 + 1.8 * bob;
  p.head.z -= 1.0;
  p.head.pitch = -0.24 - 0.06 * bob;
  p.head.roll = 0.10 * sinC(q);
  p.face.puff = 0.25 * bob;
  p.face.blush = 0.68;
  for (const [side, d] of sides) {
    p[side + 'Hand'].x = d * 7.8;
    p[side + 'Hand'].y = 27.5 + 4.8 * d * wave;
    p[side + 'Hand'].z = 17.5 + 2.2 * bob;
  }
  return p;
}

function clip(label, duration, frames, pose, loop = false) {
  return {label, duration, frames, pose, loop, next: loop ? undefined : 'idle'};
}

export const hamsterClips = {
  idle: clip('待机', 3.2, 48, idle, true),
  sit: clip('坐下', 3.0, 36, sit, true),
  walk: {...clip('碎步跑', 0.48, 28, walk, true), stride: WALK_STRIDE},
  jog: {...clip('小跑', 0.38, 28, q => run(q, false), true), stride: 52},
  run: {...clip('快速奔跑', 0.34, 28, q => run(q, true), true), stride: RUN_STRIDE},
  tap: clip('轻推', 0.46, 24, tap),
  pickup: clip('抱球', pickupDuration, 36, pickup),
  gather: {...clip('俯身取食', 0.86, 30, gather), next:'eat'},
  nibble: clip('嗑瓜子', 1.8, 42, nibble, true),
  stuff: clip('鼓腮', 1.65, 38, stuff),
  squeak: clip('吱吱叫', 1.25, 34, squeak),
  wash: clip('洗脸', 1.75, 42, wash),
  roll: clip('后滚', 0.75, 28, q => rollPose(q, -1)),
  rollForward: clip('前滚', 0.75, 28, q => rollPose(q, 1)),
  eat: clip('进食', 1.4, 36, nibble, true),
  drink: clip('喝水', 1.5, 36, drink, true),
  sleep: clip('蜷睡', 3.6, 48, sleep, true),
  beg: clip('讨食', 1.65, 32, beg, true)
};

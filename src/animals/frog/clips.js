import {createPose} from '../../engine/pose.js';
import {bump, clamp, cosC, sinC, smoothstep, win} from '../../engine/math.js';

export const sides = [['left', 1], ['right', -1]];
export const frogPose = createPose({
  root: {x:0, y:0, z:0, yaw:0, pitch:0, roll:0},
  body: {x:0, y:18, z:-4, pitch:0, roll:0},
  head: {x:0, y:6, z:13, yaw:0, pitch:-0.36, roll:0},
  face: {blink:0, puff:0, open:0},
  leftHand: {x:18, y:0, z:16}, rightHand: {x:-18, y:0, z:16},
  leftFoot: {x:23, y:0, z:-12}, rightFoot: {x:-23, y:0, z:-12},
  legs: {extend:0, tuck:0},
  fx: {phase:0, zzz:0, ripple:0}
}, ['root.yaw','root.roll','head.yaw']);

function idle(q) {
  const p = frogPose.rest();
  p.body.y += 0.52 * sinC(q);
  p.head.pitch += 0.028 * sinC(q);
  p.face.blink = bump(q, 0.7, 0.034);
  p.face.puff = 0.07 * (1 - cosC(q));
  return p;
}

// Ground contact at either end. During flight the ankles unfold behind the
// frog, then tuck forward before the forefeet take the landing.
export const takeoff = 0.18, landing = 0.78;
export function hop(q, height) {
  const p = frogPose.rest();
  const t = clamp((q - takeoff) / (landing - takeoff));
  const arc = 4 * t * (1 - t);
  const force = Math.min(1, height / 20);
  const squat = (bump(q, 0.115, 0.115) + bump(q, 0.851, 0.149)) * force;
  const stretch = win(t, 0, 0.92, 0.28) * force;
  p.root.y = height * arc;
  p.body.y -= 4.8 * squat;
  p.head.y -= 3 * squat;
  p.head.pitch += 0.16 * squat;
  p.body.pitch = (2 * t - 1) * 0.7 * arc * force;
  p.legs.extend = stretch;
  p.face.blink = bump(q, 0.83, 0.045) * force;
  for (const [side, d] of sides) {
    const hand = p[side + 'Hand'], foot = p[side + 'Foot'];
    hand.x += d * (3 * squat - 5 * stretch);
    hand.z += 17 * stretch + 5 * squat;
    hand.y += arc * (12 - 22 * t) * force + stretch;
    foot.z -= 31 * stretch;
    foot.x -= d * 11 * stretch;
    foot.y += (t * 22 - 10) * arc * force;
  }
  return p;
}

function tilt(q) {
  const p = idle(q);
  const lean = win(q, 0.06, 0.93, 0.27);
  p.body.roll = 0.17 * lean;
  p.body.x -= 3 * lean;
  p.head.roll = 0.22 * lean;
  p.leftHand.y += 8 * lean;
  p.leftHand.z += 3 * lean;
  return p;
}

function croak(q) {
  const p = idle(q);
  const puff = bump(q, 0.31, 0.29) + 0.78 * bump(q, 0.72, 0.21);
  p.face.puff = puff;
  p.head.pitch -= 0.24 * puff;
  p.head.y += 3 * puff;
  p.face.open = bump(q, 0.49, 0.13) + bump(q, 0.85, 0.11);
  return p;
}

function strike(q) {
  const p = frogPose.rest();
  const lean = bump(q, 0.43, 0.33);
  p.body.pitch = 0.14 * lean;
  p.body.z += 6 * lean;
  p.head.pitch += 0.15 * lean;
  p.head.y -= 3 * lean;
  p.head.z += 4 * lean;
  p.face.blink = bump(q, 0.44, 0.086);
  for (const [side, d] of sides) {
    p[side + 'Hand'].x = d * (18 - 3 * lean);
    p[side + 'Hand'].z += 19 * lean;
    p[side + 'Hand'].y += 5 * bump(q, 0.26, 0.17);
  }
  return p;
}

function rest(q, asleep) {
  const p = idle(q);
  p.body.y -= asleep ? 6 : 2.5;
  p.head.y -= asleep ? 6 : 1;
  p.head.pitch += asleep ? 0.23 : 0.06;
  if (asleep) {
    p.face.blink = 1;
    p.fx.zzz = 0.8;
    p.fx.phase = q;
    p.leftHand.z = p.rightHand.z = 24;
  }
  return p;
}

function swim(q) {
  const p = idle(q);
  const kick = win(q, 0.11, 0.95, 0.32);
  p.legs.extend = kick;
  p.body.roll = sinC(q) * 0.08;
  p.head.pitch -= 0.23;
  p.fx.ripple = 1;
  p.fx.phase = q;
  for (const [side, d] of sides) {
    p[side + 'Foot'] = {x:d * (22 + 9 * sinC(q) - 10 * kick), y:8, z:-17 - 28 * kick};
    p[side + 'Hand'] = {x:d * (23 - 10 * cosC(q)), y:9, z:12 + 16 * sinC(q)};
  }
  return p;
}

function roll(q) {
  const p = idle(q);
  const flip = smoothstep(0.04, 0.36, q) + smoothstep(0.64, 0.96, q);
  const back = win(q, 0, 1, 0.32);
  p.root.roll = Math.PI * flip;
  p.root.y = 45 * (1 - Math.cos(p.root.roll)) / 2 + 8 * Math.sin(p.root.roll) ** 2;
  p.legs.tuck = back;
  for (const [side, d] of sides) {
    p[side + 'Foot'].x -= d * 10 * back;
    p[side + 'Foot'].y += (2 + d * 4 * sinC(4 * q)) * back;
    p[side + 'Hand'].x -= d * 5 * back;
    p[side + 'Hand'].y += (2 - d * 4 * sinC(4 * q)) * back;
  }
  return p;
}

function clip(label, duration, frames, pose, loop = false) {
  return {label, duration, frames, pose, loop, next: loop ? undefined : 'idle'};
}

export const frogClips = {
  idle: clip('待机', 3.1, 48, idle, true),
  walk: clip('小跳', 0.45, 24, q => hop(q, 7), true),
  run: clip('连跳', 0.38, 24, q => hop(q, 20), true),
  jump: clip('弹跳', 1.08, 48, q => hop(q, 40)),
  pounce: clip('扑球', 1.55, 48, q => hop(q, 30)),
  tap: clip('拍地', 0.56, 24, strike),
  tilt: clip('歪头', 1.8, 42, tilt),
  croak: clip('鼓腮', 1.3, 36, croak),
  sit: clip('蹲坐', 2.8, 36, q => rest(q, false), true),
  roll: clip('翻肚皮', 2.45, 60, roll),
  swim: clip('蛙泳', 1.3, 36, swim, true),
  eat: clip('进食', 1.08, 30, strike, true),
  drink: clip('喝水', 1.6, 36, q => {
    const p = rest(q, false);
    const sip = win(q, 0, 1, 0.28);
    p.head.pitch += 0.61 * sip;
    p.head.y -= 4 * sip;
    p.face.puff = 0.26 * sip * (1 + sinC(q * 3));
    return p;
  }, true),
  sleep: clip('趴睡', 3.8, 48, q => rest(q, true), true)
};

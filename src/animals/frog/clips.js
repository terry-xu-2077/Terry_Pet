import {createPose} from '../../engine/pose.js';
import {bump, clamp, cosC, frac, sinC, smoothstep, win} from '../../engine/math.js';
import {grabTime, pullTime, pickupDuration, strikePhase, pouncePhase} from '../../toys/ball.js';

export const sides = [['left', 1], ['right', -1]];
export const frogPose = createPose({
  root: {x:0, y:0, z:0, yaw:0, pitch:0, roll:0},
  body: {x:0, y:18, z:-4, pitch:0, roll:0},
  head: {x:0, y:6, z:13, yaw:0, pitch:-0.36, roll:0},
  face: {blink:0, puff:0, open:0},
  tongue: {extend:0, grip:0, aimed:0, x:0, y:0},
  leftHand: {x:18, y:0, z:16}, rightHand: {x:-18, y:0, z:16},
  leftFoot: {x:23, y:0, z:-12}, rightFoot: {x:-23, y:0, z:-12},
  legs: {extend:0, tuck:0, crawl:0},
  fx: {phase:0, zzz:0, ripple:0, croak:0}
}, ['root.yaw','root.roll','head.yaw']);

function idle(q) {
  const p = frogPose.rest();
  p.body.y += 0.52 * sinC(q);
  p.head.pitch += 0.028 * sinC(q);
  p.face.blink = bump(q, 0.7, 0.034);
  p.face.puff = 0.07 * (1 - cosC(q));
  return p;
}

// Diagonal pairs trade support. The planted half travels back exactly as
// fast as the body advances, with a short overlap between steps.
const crawlStride = 32;
function crawl(q) {
  const p = frogPose.rest();
  const sway = sinC(q);
  p.legs.crawl = 1;
  p.body.y -= 2.1 + 0.65 * cosC(2*q);
  p.body.x = 2.1 * sway;
  p.body.roll = -0.085 * sway;
  p.head.yaw = 0.095 * sinC(q - 0.12);
  p.head.pitch += 0.095 + 0.04 * sinC(2*q);
  for (const [side, d] of sides) {
    for (const front of [true, false]) {
      const foot = p[side + (front ? 'Hand' : 'Foot')];
      const t = frac(q + (d > 0 ? 0 : 0.5) + (front ? 0 : 0.54));
      const swing = clamp((t - 0.56) / 0.44);
      const lift = Math.sin(Math.PI * swing) ** 2;
      foot.z += crawlStride * (0.28 - t + smoothstep(0, 1, swing)) + (front ? 4 : -2);
      foot.x += d * (2 + 3 * lift);
      foot.y = (front ? 5.6 : 4.6) * lift;
    }
  }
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
  p.fx.croak = puff;
  p.fx.phase = q;
  return p;
}

function eat(q) {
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

function flick(p, q, impact, windup, release) {
  const lean = bump(q, impact, windup * 2);
  p.body.z += 2.2 * lean;
  p.head.y -= 2.8 * lean;
  p.head.pitch += 0.27 * lean;
  // Snap the tongue out and back independently of the body anticipation.
  // Keep a brief contact plateau so the hit remains visible at runtime frame rates.
  const start = impact - windup * 0.55;
  const retract = impact + windup * 0.16;
  const end = retract + (release - impact) * 0.40;
  p.face.open = smoothstep(start - windup * 0.3, start, q) *
    (1 - smoothstep(end, end + 0.06, q));
  p.tongue.extend = smoothstep(start, impact, q) * (1 - smoothstep(retract, end, q));
  return p;
}

function pickup(q) {
  const p = frogPose.rest();
  const t = q * pickupDuration;
  const dip = smoothstep(0, grabTime, t) * (1 - smoothstep(grabTime, pullTime, t));
  p.head.pitch += 0.34 * dip;
  p.head.y -= 3 * dip;
  p.face.open = smoothstep(0.07, 0.19, t) * (1 - 0.68 * smoothstep(grabTime, pullTime, t));
  p.tongue.extend = smoothstep(0.23, grabTime, t);
  p.tongue.grip = smoothstep(grabTime, pullTime, t);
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
  // Anticipation dip -> lively roll onto back with joyful rocking & pedaling -> elastic recovery.
  const prep = bump(q, 0.06, 0.06);
  const settle = bump(q, 0.94, 0.06);
  const flip = smoothstep(0.06, 0.34, q) + smoothstep(0.66, 0.94, q);
  const belly = win(q, 0.24, 0.76, 0.16);
  const rock = Math.sin(q * Math.PI * 6) * 0.24 * belly;
  const back = win(q, 0.06, 0.94, 0.22);
  p.root.roll = Math.PI * flip + rock - 0.16 * prep + 0.09 * settle;
  p.root.y = 43 * (1 - Math.cos(Math.PI * flip)) / 2 + 7 * Math.sin(Math.PI * flip) ** 2;
  p.body.y -= 3.2 * prep + 2.6 * settle;
  p.body.pitch += 0.14 * prep - 0.16 * belly + 0.08 * settle;
  p.head.pitch += 0.18 * prep - 0.22 * belly;
  p.head.roll += (0.20 * Math.sin(q * Math.PI * 5) - 0.14) * belly;
  p.head.yaw += 0.18 * Math.cos(q * Math.PI * 4) * belly;
  p.face.blink = Math.max(p.face.blink, 0.85 * belly);
  p.face.puff = Math.max(p.face.puff, 0.22 * belly * (0.5 + 0.5 * Math.sin(q * Math.PI * 8)));
  p.legs.tuck = back;
  for (const [side, d] of sides) {
    const pedal = Math.sin((q * 5.2 + (d > 0 ? 0 : 0.5)) * Math.PI * 2);
    const wave = Math.cos((q * 5.2 + (d > 0 ? 0.25 : 0.75)) * Math.PI * 2);
    p[side + 'Foot'].x -= d * (9 + 3 * wave) * back;
    p[side + 'Foot'].y += (4 + 6.5 * pedal) * back;
    p[side + 'Foot'].z += 7 * wave * belly;
    p[side + 'Hand'].x -= d * (4.5 + 2.5 * pedal) * back;
    p[side + 'Hand'].y += (4 - 5.5 * pedal) * back;
    p[side + 'Hand'].z += 6 * wave * belly;
  }
  return p;
}

function clip(label, duration, frames, pose, loop = false) {
  return {label, duration, frames, pose, loop, next: loop ? undefined : 'idle'};
}

function beg(q) {
  const p = frogPose.rest();
  const bob = 0.5 + 0.5 * sinC(q * 2);
  const wave = sinC(q * 3);
  p.body.y += 3.2 + 1.5 * bob;
  p.body.pitch = -0.22 - 0.05 * bob;
  p.head.y += 3.0 + 1.2 * bob;
  p.head.pitch -= 0.24 + 0.05 * bob;
  p.head.roll = 0.08 * sinC(q);
  p.face.puff = 0.24 * bob;
  for (const [side, d] of sides) {
    p[side + 'Hand'].x = d * 15;
    p[side + 'Hand'].y += 13 + 3.8 * d * wave;
    p[side + 'Hand'].z += 11 + 2.5 * bob;
  }
  return p;
}

export const frogClips = {
  idle: clip('待机', 3.1, 48, idle, true),
  walk: {...clip('爬行', 0.64, 32, crawl, true), stride:crawlStride},
  jog: clip('小跳', 0.45, 24, q => hop(q, 7), true),
  run: clip('连跳', 0.38, 24, q => hop(q, 20), true),
  jump: clip('弹跳', 1.08, 48, q => hop(q, 40)),
  pounce: clip('扑球', 1.55, 48, q => flick(hop(q, 30), q, pouncePhase, 0.095, 0.86)),
  tap: clip('弹舌击球', 0.56, 24, q => flick(frogPose.rest(), q, strikePhase, 0.21, 0.7)),
  pickup: clip('卷舌捡球', pickupDuration, 40, pickup),
  tilt: clip('歪头', 1.8, 42, tilt),
  croak: clip('鼓腮', 1.3, 36, croak),
  sit: clip('蹲坐', 2.8, 36, q => rest(q, false), true),
  roll: clip('翻肚皮', 2.45, 60, roll),
  swim: clip('蛙泳', 1.3, 36, swim, true),
  eat: clip('进食', 1.08, 30, eat, true),
  drink: clip('喝水', 1.6, 36, q => {
    const p = rest(q, false);
    const sip = win(q, 0, 1, 0.28);
    p.head.pitch += 0.61 * sip;
    p.head.y -= 4 * sip;
    p.face.puff = 0.26 * sip * (1 + sinC(q * 3));
    return p;
  }, true),
  sleep: clip('趴睡', 3.8, 48, q => rest(q, true), true),
  beg: clip('讨食', 1.75, 32, beg, true)
};

import { IDLE_0 } from './locomotion.js';
import { Pose } from './pose.js';
import { buildSeq } from '../../engine/pose.js';
import { DEG, smoothstep, sinC, cosC, bump, win } from '../../engine/math.js';
const {sin, PI, pow} = Math;

// 4. SIT (Pose 1 & Pose 11): plump flat-bottomed cream pear, big head (~50% total height),
// two neat central front legs with dark socks, cream haunches on sides, graceful S-curved upright tail on viewer's right!
export const SIT_BASE = Pose.make({
  pelvis: {y: 13.0, z: -5.5},
  chest:  {y: 28.5, z: 3.2},
  head:   {y: 52.0, z: 10.5, yaw: 0, roll: 0, pitch: -1 * DEG},
  legFL:  {x: 4.5,  y: 0, z: 16.8},
  legFR:  {x: -4.5, y: 0, z: 16.8},
  legBL:  {x: 6.5,  y: 2.0, z: -8.5, curl: 0.9},
  legBR:  {x: -6.5, y: 2.0, z: -8.5, curl: 0.9},
  // Emerges low at the bottom-right pear haunch, curves up-inward at mid-height, then hooks outward into a crisp S-shape (Fig 2 & Fig 3)!
  tail:   {lift: -18 * DEG, side: -108 * DEG, curlUp: 8 * DEG, tipUp: 118 * DEG, sHook: 96 * DEG, curlSide: 10 * DEG, ground: 1}
});

export function clipSit(q) {
  const p = Pose.clone(SIT_BASE);
  const br = 0.5 - 0.5 * cosC(2 * q);
  p.chest.y += 0.85 * br;
  p.root.squash = 1 + 0.012 * br;
  p.head.y += 1.1 * (0.5 - 0.5 * cosC(2 * q - 0.08));
  p.head.x += 0.45 * sinC(q);
  p.head.roll += 2.5 * DEG * sinC(q);
  p.tail.curlSide += 14 * DEG * sinC(q - 0.12);
  p.tail.curlUp += 10 * DEG * sinC(2 * q - 0.20);
  p.eyes.open = 1 - bump(q, 0.40, 0.032);
  const tw = bump(q, 0.72, 0.025);
  p.earR.splay += 20 * DEG * tw;
  p.earR.pitch += 11 * DEG * tw;
  return p;
}

// 5. LOADING (Pose 5): adorable big curious head-tilt while seated!
export function clipLoading(q) {
  const p = Pose.clone(SIT_BASE);
  const br = 0.5 - 0.5 * cosC(2 * q);
  p.chest.y += 0.8 * br;
  p.head.y += 1.0 * (0.5 - 0.5 * cosC(2 * q - 0.08));
  const leftTilt  = win(q, 0.08, 0.48, 0.10);
  const rightTilt = win(q, 0.56, 0.94, 0.10);
  p.head.roll += 20 * DEG * leftTilt - 18 * DEG * rightTilt;
  p.head.x += 3.2 * leftTilt - 3.0 * rightTilt;
  p.earL.splay += 8 * DEG * leftTilt;
  p.earR.splay += 8 * DEG * rightTilt;
  p.eyes.open = 1 - bump(q, 0.52, 0.03);
  p.tail.curlSide += 16 * DEG * sinC(q - 0.10);
  return p;
}

// 6 & 7. LIE DOWN (Pose 7 Loaf) & SLEEP (Pose 8 Curled Mochi Ball):
// - Pose 7 (LOAF_BASE): plump horizontal cream loaf extending to the right, open-eyed face above two neat dark front paw-buns, tail hugging bottom-right floor!
// - Pose 8 (SLEEP_BASE): plump high-arched round cream back curving behind/above low tucked head, closed ︶ ︶ eyes, two neat paw-buns under chin, tail wrapping bottom-right outer edge!
export const LOAF_BASE = Pose.make({
  pelvis: {x: 18.5, y: 16.0, z: -5.5,  roll: 0},
  chest:  {x: -1.5, y: 15.0, z: 6.5,   roll: 0},
  head:   {x: -6.5, y: 23.8, z: 17.8,  yaw: 6 * DEG, pitch: 2 * DEG, roll: 0},
  earL:   {pitch: 4 * DEG, splay: 4 * DEG},
  earR:   {pitch: 4 * DEG, splay: 4 * DEG},
  legFL:  {x: -1.2, y: 0, z: 24.5, curl: 0.2},
  legFR:  {x: -10.5, y: 0, z: 24.2, curl: 0.2},
  legBL:  {x: 16.0, y: 2.5, z: -3.5, curl: 0.95},
  legBR:  {x: 9.0,  y: 2.5, z: -4.5, curl: 0.95},
  tail:   {lift: -45 * DEG, side: -35 * DEG, curlUp: 0, curlSide: -118 * DEG, ground: 1},
  eyes:   {open: 1, happy: 0},
  fx:     {zzz: 0}
});

export const SLEEP_BASE = Pose.make({
  pelvis: {x: 9.6,  y: 20.8, z: -7.6,  roll: -5 * DEG},
  chest:  {x: -1.2, y: 17.0, z: 6.5,   roll: 0},
  head:   {x: -3.6, y: 20.8, z: 17.8,  yaw: 6 * DEG, pitch: 8 * DEG, roll: 3 * DEG},
  earL:   {pitch: 6 * DEG, splay: 5 * DEG},
  earR:   {pitch: 6 * DEG, splay: 5 * DEG},
  legFL:  {x: 1.2,  y: 0, z: 24.0, curl: 0.25},
  legFR:  {x: -7.4, y: 0, z: 23.6, curl: 0.25},
  legBL:  {x: 8.4,  y: 2.5, z: -4.5, curl: 0.95},
  legBR:  {x: 1.2,  y: 2.5, z: -5.0, curl: 0.95},
  // Pressed gently onto the floor (curlUp < 0) around the outer (+X) bottom perimeter so it hugs the base cleanly at all 8 angles!
  tail:   {lift: -48 * DEG, side: -44 * DEG, curlUp: -22 * DEG, curlSide: -126 * DEG, ground: 1},
  eyes:   {open: 0, happy: 0.1},
  fx:     {zzz: 1}
});

const lieDownSeq = (() => {
  const k1 = Pose.over(SIT_BASE, {
    pelvis: {y: 14.5, z: -9.5}, chest: {y: 18.5, z: 9.5}, head: {y: 35.5, z: 17.5, pitch: 4 * DEG},
    legFL: {x: 6.5, z: 21.5}, legFR: {x: -4.5, z: 21.5}
  });
  return buildSeq([[0, IDLE_0], [0.26, k1], [0.66, LOAF_BASE], [1, Pose.over(SLEEP_BASE, {fx: {zzz: 0}})]], {tail: 0.06, earL: 0.03, earR: 0.03});
})();

export function clipLieDown(q) {
  const p = lieDownSeq(q);
  p.fx.zzz = smoothstep(0.86, 1.0, q);
  return p;
}

export function clipSleep(q) {
  const p = Pose.clone(SLEEP_BASE);
  const br = 0.5 - 0.5 * cosC(q);
  p.pelvis.y += 1.2 * br;
  p.chest.y  += 1.0 * br;
  p.root.squash = 1 + 0.025 * br;
  p.head.y   += 0.5 * (0.5 - 0.5 * cosC(q - 0.12));
  const dream = bump(q, 0.72, 0.035);
  p.earL.pitch += (3 * br + 10 * dream) * DEG;
  p.earR.pitch += 3 * DEG * br;
  p.tail.curlSide -= 5 * DEG * sinC(q - 0.20);
  p.fx.zzz = 1;
  p.fx.phase = q;
  return p;
}

export function addHeadShake(p, q, a, b, cycles) {
  if (q <= a || q >= b) return;
  const w = (q - a) / (b - a);
  const env = pow(sin(PI * w), 1.2);
  const s0 = sinC(cycles * w), s1 = sinC(cycles * w - 0.16);
  p.head.roll += 16 * DEG * env * s0;
  p.head.yaw  += 13 * DEG * env * s0;
  p.earL.splay += 20 * DEG * env * (0.6 - s1);
  p.earR.splay += 20 * DEG * env * (0.6 + s1);
  p.chest.roll += 4 * DEG * env * sinC(cycles * w - 0.10);
  p.eyes.open *= 1 - 0.92 * smoothstep(0, 0.2, w) * (1 - smoothstep(0.8, 1, w));
}

// 8. WAKE: peek -> big yawn bow stretch -> stand -> head shake
const wakeSeq = (() => {
  const k1 = Pose.over(LOAF_BASE, {head: {y: 29, z: 19, yaw: -4 * DEG}, eyes: {open: 0.65}});
  const k2 = Pose.over(IDLE_0, {
    pelvis: {y: 29.5, z: -14}, chest: {y: 14.5, z: 14},
    head:   {y: 27.5, z: 24.5, pitch: -6 * DEG},
    legFL:  {x: 8.2, y: 0, z: 26}, legFR: {x: -8.2, y: 0, z: 26},
    tail:   {lift: 74 * DEG, curlUp: 38 * DEG},
    eyes:   {open: 0.15, happy: 0.85}, mouth: {open: 0.65, blush: 0.4}
  });
  return buildSeq([[0, Pose.over(SLEEP_BASE, {fx: {zzz: 0}})], [0.22, k1], [0.50, k2], [0.74, IDLE_0], [1, IDLE_0]], {tail: 0.04, earL: 0.025, earR: 0.025});
})();

export function clipWake(q) {
  const p = wakeSeq(q);
  p.fx.zzz = 1 - smoothstep(0, 0.08, q);
  addHeadShake(p, q, 0.76, 0.95, 3.0);
  return p;
}

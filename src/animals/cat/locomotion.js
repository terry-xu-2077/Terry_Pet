import { walkFoot, runFoot } from '../../engine/gait.js';
import { Pose } from './pose.js';
import { TAU, DEG, clamp, smoothstep, sinC, cosC, bump, hold4 } from '../../engine/math.js';
const {max, pow} = Math;

const STAND = spec => Pose.merge(Pose.make({
  pelvis: {y: 23.2, z: -13.8},
  chest:  {y: 24.6, z: 12.2},
  head:   {y: 44.2, z: 20.4},
  legFL:  {x: 8.4,  y: 0, z: 15.2},
  legFR:  {x: -8.4, y: 0, z: 15.2},
  legBL:  {x: 8.8,  y: 0, z: -16.8},
  legBR:  {x: -8.8, y: 0, z: -16.8},
  tail:   {lift: 56 * DEG, curlUp: 58 * DEG, side: 0, curlSide: 0, ground: 1}
}), spec);

const IDLE_BASE = STAND();

// 1. IDLE: cozy compact standing with gentle breathing, curious glance, ear flick & swaying S-tail
export function clipIdle(q) {
  const p = Pose.clone(IDLE_BASE);
  const br = 0.5 - 0.5 * cosC(2 * q);
  p.chest.y += 0.9 * br;
  p.pelvis.y += 0.5 * br;
  p.root.squash = 1 + 0.015 * br;
  p.head.y += 1.2 * (0.5 - 0.5 * cosC(2 * q - 0.08));
  p.head.x += 0.8 * sinC(q);
  const glance = hold4(q, 0.40, 0.56, 0.66, 0.82);
  p.head.yaw += 8 * DEG * glance;
  p.head.roll += 6 * DEG * glance;
  p.pelvis.x = p.chest.x = 0.65 * sinC(q);
  p.tail.side += 14 * DEG * sinC(q);
  p.tail.curlSide += 30 * DEG * sinC(q - 0.15);
  p.tail.curlUp += 10 * DEG * sinC(2 * q - 0.20);
  p.tail.wave = 0.08; p.tail.phase = TAU * q;
  p.eyes.open = 1 - bump(q, 0.30, 0.032);
  const tw = bump(q, 0.58, 0.024) + 0.65 * bump(q, 0.64, 0.022);
  p.earL.splay += 20 * DEG * tw;
  p.earL.pitch += 12 * DEG * tw;
  return p;
}
export const IDLE_0 = clipIdle(0);
// 2. WALK: graceful 4-beat feline stroll with unfolded natural leg extension, crisp belly gap, spine wave & fluid S-tail
export const WALK_CFG = {stride: 33, duty: 0.60};
const WALK_OFF = {legBL: 0.00, legFL: 0.25, legBR: 0.50, legFR: 0.75};

export function clipWalk(q) {
  const p = STAND();
  for (const name in WALK_OFF) {
    const isF = name[3] === 'F';
    const side = name[4] === 'L' ? 1 : -1;
    const g = walkFoot(q - WALK_OFF[name], WALK_CFG.stride, WALK_CFG.duty, isF ? 4.2 : 3.4);
    p[name].z = (isF ? 18.0 : -19.0) + g.z;
    p[name].y = g.y;
    p[name].curl = (isF ? 0.32 : 0.20) * g.curl;
    p[name].x = side * (5.8 - 0.8 * g.swing);
  }
  p.pelvis.y = 25.6 + 1.05 * cosC(2 * q - 0.62);
  p.chest.y  = 26.8 + 1.05 * cosC(2 * q - 1.12);
  p.pelvis.z = -15.0 + 0.60 * cosC(2 * q - 0.50);
  p.chest.z  =  13.8 + 0.60 * cosC(2 * q - 0.95);
  p.pelvis.x = 1.25 * cosC(q - 0.31);
  p.chest.x  = 1.05 * cosC(q - 0.56);
  p.pelvis.roll = 4.2 * DEG * cosC(q - 0.31);
  p.chest.roll  = 3.8 * DEG * cosC(q - 0.56);
  p.head.y = 46.0 + 0.95 * cosC(2 * q - 1.28);
  p.head.z = 22.2 + 0.75 * cosC(2 * q - 0.32);
  p.head.x = 0.85 * cosC(q - 0.62);
  p.head.pitch = 1.5 * DEG + 2.0 * DEG * cosC(2 * q - 0.22);
  p.head.roll  = -2.0 * DEG * cosC(q - 0.58);
  p.root.squash = 1 + 0.012 * cosC(2 * q - 0.15);
  p.earL.pitch = p.earR.pitch = 3 * DEG + 2.5 * DEG * cosC(2 * q - 0.45);
  Object.assign(p.tail, {
    lift: 55 * DEG + 6 * DEG * cosC(2 * q - 0.80),
    curlUp: 58 * DEG + 12 * DEG * cosC(2 * q - 1.06),
    side: 14 * DEG * cosC(q - 0.45),
    curlSide: 32 * DEG * cosC(q - 0.68),
    wave: 0.14, phase: -TAU * q
  });
  return p;
}

// 3. RUN: feline rotary gallop with full airborne stretch (q~0.37), front pull & clean separated arched gather (q~0.85)
export const RUN_CFG = {stride: 108, duty: 0.25};
const RUN_OFF = {legBL: 0.92, legBR: 0.02, legFR: 0.44, legFL: 0.54};

export function clipRun(q) {
  const p = STAND();
  const stretch = cosC(q - 0.37);
  const extAir  = pow(max(0, cosC(q - 0.36)), 1.5);
  const gathAir = pow(max(0, cosC(q - 0.85)), 1.9);
  const flight  = clamp(extAir * 1.0 + gathAir * 0.45, 0, 1);

  for (const name in RUN_OFF) {
    const isF = name[3] === 'F';
    const side = name[4] === 'L' ? 1 : -1;
    // Keep front & hind paws cleanly separated in gather (+7.2 vs -7.2) so they never merge into one lump!
    const g = isF
      ? runFoot(q - RUN_OFF[name], 34.2,  7.2, RUN_CFG.duty, 6.8, true)
      : runFoot(q - RUN_OFF[name], -7.2, -34.2, RUN_CFG.duty, 6.2, false);
    p[name].z = g.z;
    p[name].y = g.y + extAir * (isF ? 4.8 : 5.5) + gathAir * 0.8;
    p[name].curl = (isF ? 0.68 : 0.56) * g.curl;
    p[name].x = side * (isF ? 7.4 : 8.8);
  }

  p.pelvis.y = 26.0 + 4.4 * extAir + 3.2 * gathAir + 2.6 * cosC(q - 0.68);
  p.chest.y  = 26.6 + 4.8 * extAir + 2.2 * gathAir + 3.0 * cosC(q - 0.22);
  p.pelvis.z = -15.4 - 4.2 * stretch;
  p.chest.z  =  14.4 + 4.2 * stretch;
  p.head.y   = 45.0 + 3.8 * extAir + 1.4 * gathAir + 1.6 * cosC(q - 0.30);
  p.head.z   = 24.4 + 4.4 * stretch;
  p.head.pitch = 6.5 * DEG - 5.0 * DEG * cosC(q - 0.38);
  p.root.squash = 1 + 0.036 * stretch;
  p.earL.pitch = p.earR.pitch = 18 * DEG + 6 * DEG * cosC(q - 0.62);
  p.earL.splay = p.earR.splay = 7 * DEG;

  Object.assign(p.tail, {
    lift: 28 * DEG - 14 * DEG * cosC(q - 0.42),
    curlUp: 38 * DEG - 22 * DEG * cosC(q - 0.52),
    side: 8 * DEG * sinC(q),
    curlSide: 16 * DEG * sinC(q - 0.16),
    wave: 0.28, phase: -TAU * q
  });
  p.shadow.scale = 1 - 0.16 * flight;
  p.shadow.alpha = 1 - 0.24 * flight;
  return p;
}

export function evalLocomotion(gallop, q) {
  const g = smoothstep(0, 1, clamp(gallop));
  if (g <= 0.001) return clipWalk(q);
  if (g >= 0.999) return clipRun(q);
  return Pose.lerp(clipWalk(q), clipRun(q), g);
}

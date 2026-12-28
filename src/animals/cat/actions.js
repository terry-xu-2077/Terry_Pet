import { addHeadShake } from './rest.js';
import { IDLE_0 } from './locomotion.js';
import { Pose } from './pose.js';
import { buildSeq } from '../../engine/pose.js';
import { TAU, DEG, clamp, mix, smoothstep, frac, sinC, cosC, win } from '../../engine/math.js';
const {sin, cos, max, PI, pow} = Math;

function mirrorPose(p) {
  const m = Pose.clone(p);
  m.earL = Object.assign({}, p.earR); m.earR = Object.assign({}, p.earL);
  m.legFL = Object.assign({}, p.legFR); m.legFR = Object.assign({}, p.legFL);
  m.legBL = Object.assign({}, p.legBR); m.legBR = Object.assign({}, p.legBL);
  for (const g in m) {
    for (const f of ['x', 'yaw', 'roll', 'side', 'curlSide', 'lookX']) {
      if (f in m[g]) m[g][f] = -m[g][f] || 0;
    }
  }
  const t = m.fx.impactL; m.fx.impactL = m.fx.impactR; m.fx.impactR = t;
  return m;
}

// 9, 10, 11. PAW LEFT / PAW RIGHT / PAW BOTH
const PAW_HIT = 0.40;
const pawLeftSeq = (() => {
  const wind = Pose.over(IDLE_0, {
    root:   {yaw: 14 * DEG},
    pelvis: {x: 0, y: 20, z: -12.5},
    chest:  {x: -3.5, y: 31, z: 4, roll: 10 * DEG},
    head:   {x: -6.5, y: 50, z: 10, yaw: 4 * DEG, pitch: -4 * DEG, roll: -13 * DEG},
    legFL:  {x: 24, y: 40, z: 19, curl: 0.25},
    earL:   {pitch: 10 * DEG}, earR: {pitch: 10 * DEG},
    tail:   {lift: 38 * DEG, side: -14 * DEG, curlSide: -26 * DEG}
  });
  const hit = Pose.over(IDLE_0, {
    pelvis: {x: 0, y: 23.5, z: -11},
    chest:  {x: 1.5, y: 18.2, z: 16, roll: 7 * DEG},
    head:   {x: 0, y: 34.5, z: 23, yaw: 5 * DEG, pitch: 13 * DEG, roll: 5 * DEG},
    legFL:  {x: 5, y: 0, z: 34, curl: 0},
    earL:   {pitch: 20 * DEG, splay: 8 * DEG}, earR: {pitch: 20 * DEG, splay: 8 * DEG},
    tail:   {lift: 64 * DEG, side: 6 * DEG, curlSide: 10 * DEG}
  });
  const hold = Pose.over(hit, {chest: {y: 17.6}, head: {y: 33.8}, legFL: {z: 34.6}});
  const back = Pose.over(IDLE_0, {chest: {y: 25, z: 12.5}, head: {y: 44.5, z: 20.5}, legFL: {x: 8.5, y: 6, z: 21, curl: 0.45}});
  return buildSeq([[0, IDLE_0], [0.24, wind], [PAW_HIT, hit, 'hit'], [0.55, hold], [0.76, back], [1, IDLE_0]], {tail: 0.06, earL: 0.03, earR: 0.03});
})();

export function clipPawLeft(q) {
  const p = pawLeftSeq(q);
  const cy = cos(p.root.yaw), sy = sin(p.root.yaw);
  for (const name of ['legFR', 'legBL', 'legBR']) {
    const l = p[name], ox = l.x, oz = l.z;
    l.x = ox * cy - oz * sy; l.z = oz * cy + ox * sy;
  }
  p.fx.impactL = q < PAW_HIT ? 0 : pow(clamp(1 - (q - PAW_HIT) / 0.34), 1.4);
  return p;
}
export function clipPawRight(q) { return mirrorPose(clipPawLeft(q)); }

const pawBothSeq = (() => {
  const both = (spec, paw) => Pose.over(IDLE_0, Object.assign(spec, {legFL: paw, legFR: Object.assign({}, paw, {x: -paw.x})}));
  const k1 = both({pelvis: {y: 19.5, z: -13.5}, chest: {y: 22, z: 8.5}, head: {y: 41, z: 17.5}}, {x: 10, y: 3, z: 16, curl: 0.4});
  const k2 = both({pelvis: {y: 18.5, z: -11.5}, chest: {y: 36, z: 1}, head: {y: 55, z: 7, pitch: -6 * DEG}, tail: {lift: 28 * DEG, curlUp: 48 * DEG}, eyes: {open: 1.06}}, {x: 28, y: 45, z: 10, curl: 0.2});
  const k3 = both({pelvis: {y: 24.5, z: -10}, chest: {y: 17.2, z: 16}, head: {y: 33, z: 24, pitch: 14 * DEG}, earL: {pitch: 22 * DEG, splay: 9 * DEG}, earR: {pitch: 22 * DEG, splay: 9 * DEG}, tail: {lift: 72 * DEG}}, {x: 7, y: 0, z: 34, curl: 0});
  const k4 = Pose.over(k3, {chest: {y: 16.6}, head: {y: 32.2}});
  const k5 = both({chest: {y: 24.8, z: 12.5}, head: {y: 44.5, z: 20.5}}, {x: 8.8, y: 6, z: 20, curl: 0.45});
  return buildSeq([[0, IDLE_0], [0.08, k1], [0.27, k2], [PAW_HIT, k3, 'hit'], [0.56, k4], [0.78, k5], [1, IDLE_0]], {tail: 0.06, earL: 0.03, earR: 0.03});
})();

export function clipPawBoth(q) {
  const p = pawBothSeq(q);
  p.fx.impactL = p.fx.impactR = q < PAW_HIT ? 0 : pow(clamp(1 - (q - PAW_HIT) / 0.34), 1.4);
  return p;
}

// EAT & DRINK: unified natural bowl crouch matching real cat posture (low crouched body, front paws braced, muzzle dipped into bowl)
export function clipEat(q) {
  const munch = sin(q * TAU * 3);
  const dip = 0.5 - 0.5 * cos(q * TAU);
  return Pose.over(IDLE_0, {
    pelvis: {y: 16.5, z: -13.5},
    chest:  {y: 15.2 - dip * 0.5, z: 12.5},
    head:   {y: 18.2 - dip * 1.4 + munch * 0.6, z: 27.2 + dip * 0.8, pitch: (38 + dip * 4 - munch * 2.5) * DEG, roll: sin(q * TAU) * 1.5 * DEG},
    earL:   {pitch: 12 * DEG, splay: 4 * DEG},
    earR:   {pitch: 12 * DEG, splay: 4 * DEG},
    legFL:  {x: 8.6, y: 0, z: 16.5},
    legFR:  {x: -8.6, y: 0, z: 16.5},
    legBL:  {x: 8.8, y: 0, z: -14.5},
    legBR:  {x: -8.8, y: 0, z: -14.5},
    tail:   {lift: 22 * DEG, side: sin(q * TAU) * 8 * DEG, curlSide: sin(q * TAU) * 10 * DEG},
    mouth:  {open: max(0, munch) * 0.24},
    eyes:   {open: 0.78}
  });
}

export function clipDrink(q) { return clipEat(q); }

// 12. STRETCH (Pose 4 & Pose 9): low puppy-bow stretch with big cute face between extended dark front paws & high rump!
const stretchSeq = (() => {
  const bow = Pose.over(IDLE_0, {
    pelvis: {y: 29.5, z: -16.5},
    chest:  {y: 12.8, z: 13.5},
    head:   {y: 22.8, z: 22.5, yaw: 26 * DEG, pitch: -10 * DEG, roll: -5 * DEG},
    earL:   {pitch: 6 * DEG, splay: 4 * DEG},
    earR:   {pitch: 6 * DEG, splay: 4 * DEG},
    legFL:  {x: 8.2,  y: 0, z: 34.5, curl: 0},
    legFR:  {x: -8.2, y: 0, z: 34.5, curl: 0},
    legBL:  {x: 8.8,  y: 0, z: -18.5},
    legBR:  {x: -8.8, y: 0, z: -18.5},
    tail:   {lift: 74 * DEG, curlUp: 54 * DEG, side: 0, curlSide: 0}
  });
  const deeper = Pose.over(bow, {chest: {y: 11.8, z: 14.5}, head: {y: 21.8, z: 23.5}, pelvis: {y: 31.0}, legFL: {z: 36.2}, legFR: {z: 36.2}});
  return buildSeq([[0, IDLE_0], [0.22, bow], [0.52, deeper], [0.76, bow], [1, IDLE_0]], {tail: 0.06, earL: 0.03, earR: 0.03});
})();

export function clipStretch(q) {
  const p = stretchSeq(q);
  const w = win(q, 0.20, 0.78, 0.10);
  p.tail.curlSide += 12 * DEG * w * sin(q * 22);
  return p;
}

// 13. MEOW: lift chin, happy crescent eyes & cute pink open mouth + speech bubble
const meowSeq = (() => {
  const inhale = Pose.over(IDLE_0, {chest: {y: 23.8}, head: {y: 43.2, pitch: 5 * DEG}});
  const call = Pose.over(IDLE_0, {
    chest: {y: 27.5, z: 13}, head: {y: 49.5, z: 21.5, pitch: -14 * DEG, roll: 4 * DEG},
    earL: {splay: 10 * DEG}, earR: {splay: 10 * DEG},
    tail: {lift: 72 * DEG, curlUp: 42 * DEG},
    eyes: {open: 0.2, happy: 0.9},
    mouth: {open: 0.9, blush: 0.5}
  });
  return buildSeq([[0, IDLE_0], [0.14, inhale], [0.30, call], [0.62, call], [0.82, IDLE_0], [1, IDLE_0]], {tail: 0.05});
})();

export function clipMeow(q) {
  const p = meowSeq(q);
  p.fx.meow = win(q, 0.22, 0.78, 0.10);
  p.fx.phase = q;
  return p;
}

// 14. PURR 360: happy prancing circle with hearts
const TURN_OFF = {legFL: 0, legBR: 0.04, legFR: 0.50, legBL: 0.54};
function applyTurnStep(p, yawAngle, stepArc, duty, liftH, weight, offsets) {
  for (const name in offsets) {
    const ph = frac(yawAngle / stepArc - offsets[name]);
    const l = p[name];
    let ang, lift = 0, curl = 0;
    if (ph < duty) {
      ang = stepArc * (duty * 0.5 - ph);
    } else {
      const w = (ph - duty) / (1 - duty);
      ang = stepArc * duty * (smoothstep(0, 1, w) - 0.5);
      lift = sin(PI * w);
      curl = lift * lift;
    }
    ang *= weight;
    const ox = l.x, oz = l.z;
    l.x = ox * cos(ang) + oz * sin(ang);
    l.z = oz * cos(ang) - ox * sin(ang);
    l.y += liftH * weight * lift;
    l.curl = max(l.curl, 0.8 * weight * curl);
  }
}

export function clipPurr360(q) {
  const p = Pose.clone(IDLE_0);
  const env = win(q, 0.07, 0.94, 0.10);
  const u = clamp((q - 0.09) / 0.80);
  const a = 0.16;
  const yaw = TAU * (u < a ? u * u / (2 * a) : u > 1 - a ? 1 - a - (1 - u) * (1 - u) / (2 * a) : u - a * 0.5) / (1 - a);
  p.root.yaw = q >= 0.89 ? TAU : yaw;
  applyTurnStep(p, p.root.yaw, TAU / 6, 0.56, 9.5, win(q, 0.08, 0.92, 0.07), TURN_OFF);
  const sp = (p.root.yaw / TAU) * 6;
  p.chest.y  += 2.2 * env + 1.4 * env * (0.5 - 0.5 * cosC(2 * sp));
  p.pelvis.y += 1.6 * env + 1.2 * env * (0.5 - 0.5 * cosC(2 * sp - 0.12));
  p.head.y   += 3.0 * env + 1.5 * env * (0.5 - 0.5 * cosC(2 * sp - 0.16));
  p.head.yaw += 14 * DEG * env;
  p.head.pitch -= 6 * DEG * env;
  p.tail.lift = mix(p.tail.lift, 84 * DEG, env);
  p.eyes.open = mix(1, 0.15, env);
  p.eyes.happy = env;
  p.mouth.blush = 0.65 * env;
  p.fx.hearts = win(q, 0.16, 0.88, 0.10);
  p.fx.phase = q * 2;
  return p;
}

// 15. SPIN FALL (includes Pose 10 adorable belly-up flop with 4 short dark paws in the air!)
export function clipSpinFall(q) {
  const p = Pose.clone(IDLE_0);
  if (q < 0.38) {
    const u = q / 0.38;
    const ease = u * u * (2 - u);
    p.root.yaw = TAU * 2.0 * ease;
    applyTurnStep(p, p.root.yaw, TAU / 5, 0.48, 10, win(u, 0, 1, 0.08), TURN_OFF);
    p.head.yaw = 24 * DEG * smoothstep(0, 0.25, u);
    p.tail.lift = 34 * DEG; p.tail.side = -24 * DEG; p.tail.curlSide = -55 * DEG;
  } else if (q < 0.80) {
    // Pose 10: cute reclined belly-up flop showing chubby cream belly, tilted face & 4 curled dark paws!
    const u = (q - 0.38) / 0.42;
    const fall = smoothstep(0, 0.22, u);
    const wiggle = sin(u * TAU * 2.5) * (1 - u * 0.4);
    p.root.roll = 128 * DEG * fall;
    p.root.pivotY = 17;
    p.root.y = 4 * fall;
    p.pelvis.y = mix(23.2, 16.5, fall);
    p.chest.y  = mix(24.6, 18.0, fall);
    p.head.y   = mix(44.2, 26.5, fall);
    p.head.z   = mix(20.4, 23.5, fall);
    p.head.pitch = -28 * DEG * fall;
    p.head.roll  = 16 * DEG * fall;
    p.legFL = {x: 11.5,  y: -2 * fall, z: 16 + 2 * wiggle, curl: 0.75 * fall};
    p.legFR = {x: -13.5, y: -4 * fall, z: 15 - 2 * wiggle, curl: 0.75 * fall};
    p.legBL = {x: 12.0,  y: -2 * fall, z: -13 - 2 * wiggle, curl: 0.75 * fall};
    p.legBR = {x: -13.5, y: -4 * fall, z: -12 + 2 * wiggle, curl: 0.75 * fall};
    p.tail.lift = 25 * DEG; p.tail.curlUp = 48 * DEG; p.tail.side = -35 * DEG * fall; p.tail.ground = 0;
    p.eyes.dizzy = smoothstep(0.08, 0.24, u);
    p.eyes.phase = q * 4;
    p.fx.stars = smoothstep(0.16, 0.30, u) * (1 - smoothstep(0.84, 1.0, u));
    p.fx.phase = q;
  } else {
    const u = (q - 0.80) / 0.20;
    const rec = smoothstep(0, 0.62, u);
    p.root.roll = 128 * DEG * (1 - rec);
    p.root.pivotY = 17 * (1 - rec);
    p.root.y = 4 * (1 - rec);
    p.pelvis.y = mix(16.5, 23.2, rec);
    p.chest.y  = mix(18.0, 24.6, rec);
    p.head.y   = mix(26.5, 44.2, rec);
    addHeadShake(p, u, 0.45, 0.98, 2.6);
  }
  return p;
}

// 16. ROLL: compact mochi ball forward somersault
const ROLL_BASE = Pose.make({
  root:   {pivotY: 19},
  pelvis: {y: 16, z: -8},
  chest:  {y: 23, z: 3},
  head:   {y: 36, z: 13, pitch: 28 * DEG},
  legFL:  {x: 7, y: 4, z: 7, curl: 1},
  legFR:  {x: -7, y: 4, z: 7, curl: 1},
  legBL:  {x: 8.5, y: 3, z: -2, curl: 1},
  legBR:  {x: -8.5, y: 3, z: -2, curl: 1},
  tail:   {lift: -105 * DEG, curlUp: -110 * DEG, ground: 0},
  eyes:   {open: 0.15, happy: 0.9}
});

export function clipRoll(q, direction = -1) {
  const p = Pose.clone(ROLL_BASE);
  const ang = TAU * q;
  p.root.pitch = -direction * ang;
  const g = pow(0.5 + 0.5 * cos(ang - 130 * DEG), 1.5);
  p.earL.pitch = p.earR.pitch = (10 + 55 * g) * DEG;
  p.root.y = 2.2 * g;
  return Pose.lerp(IDLE_0, p, smoothstep(0, 0.15, q) * (1 - smoothstep(0.82, 1, q)));
}

// 17. BEG: sits upright on haunches, looks up expectantly, and paddles front paws for treats
export function clipBeg(q) {
  const p = Pose.clone(IDLE_0);
  const wave = sinC(q * 3);
  const bob = 0.5 + 0.5 * sinC(q * 2);
  p.pelvis.y = 14.5;
  p.pelvis.z = -12.5;
  p.chest.y = 29.5 + 1.4 * bob;
  p.chest.z = 2.5;
  p.head.y = 48.5 + 1.6 * bob;
  p.head.z = 14.5;
  p.head.pitch = (-17 - 4 * bob) * DEG;
  p.head.roll = 5 * DEG * sinC(q);
  p.earL.pitch = -6 * DEG;
  p.earR.pitch = -6 * DEG;
  p.legFL = {x: 8.5, y: 17.5 + 5.5 * wave, z: 16.5 + 2.5 * wave, curl: 0.65};
  p.legFR = {x: -8.5, y: 17.5 - 5.5 * wave, z: 16.5 - 2.5 * wave, curl: 0.65};
  p.legBL = {x: 10.5, y: 0, z: -8.5, curl: 0};
  p.legBR = {x: -10.5, y: 0, z: -8.5, curl: 0};
  p.tail.lift = (32 + 12 * bob) * DEG;
  p.tail.side = 28 * DEG * sinC(q);
  p.tail.curlUp = 44 * DEG;
  p.tail.ground = 0.15;
  p.eyes.open = 1.0;
  p.mouth.open = 0.24 * (0.5 + 0.5 * sinC(q * 2 - 0.15));
  p.mouth.blush = 0.35;
  return p;
}

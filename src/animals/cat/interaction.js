import { clipSit } from './rest.js';
import { IDLE_0, clipIdle } from './locomotion.js';
import { Pose } from './pose.js';
import { buildSeq } from '../../engine/pose.js';
import { TAU, DEG, clamp, mix, frac, sinC, bump, hold4, V3, lerp3 } from '../../engine/math.js';
const {sin, cos, abs, max, PI} = Math;

// 17. POUNCE (Pose 3 & Pose 12): deliberate supple tail-sway crouch -> parabolic leap -> belly-slide pin!
const pounceSeq = (() => {
  const crouch = Pose.over(IDLE_0, {
    pelvis: {y: 24.5, z: -14.5},
    chest:  {y: 15.2, z: 12.5},
    head:   {y: 30.5, z: 23.5, pitch: -4 * DEG},
    earL:   {pitch: 18 * DEG, splay: 12 * DEG},
    earR:   {pitch: 18 * DEG, splay: 12 * DEG},
    legFL:  {x: 8.2, y: 0, z: 19.5},
    legFR:  {x: -8.2, y: 0, z: 19.5},
    legBL:  {x: 9.0, y: 0, z: -13.5},
    legBR:  {x: -9.0, y: 0, z: -13.5},
    tail:   {lift: 16 * DEG, curlUp: 18 * DEG}
  });
  const launch = Pose.over(IDLE_0, {
    pelvis: {y: 27.5, z: -18.0},
    chest:  {y: 33.5, z: 16.5},
    head:   {y: 49.5, z: 27.0, pitch: 2 * DEG},
    earL:   {pitch: 16 * DEG, splay: 8 * DEG}, earR: {pitch: 16 * DEG, splay: 8 * DEG},
    legFL:  {x: 6.4, y: 13.0, z: 33.0, curl: 0.25},
    legFR:  {x: -6.4, y: 13.0, z: 33.0, curl: 0.25},
    legBL:  {x: 8.4, y: 2.0, z: -29.0, curl: 0.1},
    legBR:  {x: -8.4, y: 2.0, z: -29.0, curl: 0.1},
    tail:   {lift: 26 * DEG, curlUp: 24 * DEG},
    shadow: {scale: 0.84, alpha: 0.78}
  });
  const air = Pose.over(IDLE_0, {
    pelvis: {y: 35.0, z: -19.0},
    chest:  {y: 32.5, z: 18.0},
    head:   {y: 47.5, z: 29.0, pitch: 8 * DEG},
    earL:   {pitch: 20 * DEG, splay: 10 * DEG}, earR: {pitch: 20 * DEG, splay: 10 * DEG},
    legFL:  {x: 6.0, y: 8.0, z: 36.5, curl: 0.12},
    legFR:  {x: -6.0, y: 8.0, z: 36.5, curl: 0.12},
    legBL:  {x: 8.4, y: 14.0, z: -35.0, curl: 0.28},
    legBR:  {x: -8.4, y: 14.0, z: -35.0, curl: 0.28},
    tail:   {lift: 28 * DEG, curlUp: 22 * DEG},
    shadow: {scale: 0.72, alpha: 0.62}
  });
  const land = Pose.over(IDLE_0, {
    pelvis: {y: 18.5, z: -15.5},
    chest:  {y: 14.8, z: 15.5},
    head:   {y: 29.5, z: 25.5, pitch: 6 * DEG},
    earL:   {pitch: 16 * DEG, splay: 8 * DEG}, earR: {pitch: 16 * DEG, splay: 8 * DEG},
    legFL:  {x: 6.4, y: 0, z: 32.5, curl: 0},
    legFR:  {x: -6.4, y: 0, z: 32.5, curl: 0},
    legBL:  {x: 8.8, y: 0, z: -23.5, curl: 0},
    legBR:  {x: -8.8, y: 0, z: -23.5, curl: 0},
    tail:   {lift: 18 * DEG, curlUp: 28 * DEG}
  });
  const slide = Pose.over(land, {
    pelvis: {y: 18.2, z: -14.0}, chest: {y: 15.5, z: 14.5},
    legFL: {z: 30.0}, legFR: {z: 30.0}, legBL: {z: -20.5}, legBR: {z: -20.5},
    tail: {lift: 26 * DEG, curlUp: 38 * DEG}
  });
  return buildSeq([
    [0.00, IDLE_0],
    [0.08, crouch],
    [0.46, crouch],
    [0.54, launch],
    [0.62, air],
    [0.72, land, 'hit'],
    [0.84, slide],
    [1.00, IDLE_0]
  ], {tail: 0.05, earL: 0.03, earR: 0.03});
})();

export function clipPounce(q) {
  const p = pounceSeq(q);
  if (q > 0.08 && q < 0.47) {
    const w = (q - 0.08) / 0.39;
    const env = sin(PI * w);
    const wig = sin(w * TAU * 2.0);
    p.pelvis.x += 2.4 * env * wig;
    p.pelvis.roll += 6 * DEG * env * wig;
    p.tail.side += 20 * DEG * env * sin(w * TAU * 2.0 - 0.65);
    p.tail.curlSide += 40 * DEG * env * sin(w * TAU * 2.0 - 1.35);
    p.tail.curlUp += 12 * DEG * env * sin(w * TAU * 2.0 - 0.9);
    p.tail.wave = 0.44 * env;
    p.tail.phase = -w * TAU * 2.0;
  } else if (q >= 0.47 && q < 0.90) {
    p.tail.wave = 0.22 * (1 - (q - 0.47) / 0.43);
    p.tail.phase = -q * TAU * 1.8;
  }
  if (q >= 0.71 && q <= 0.84) {
    const imp = 1 - (q - 0.71) / 0.13;
    p.fx.impactL = p.fx.impactR = imp;
  }
  return p;
}

// 18. WASH (Pose 6 seated cute raised-paw / face-grooming! From PawCursor + character sheet Row 2 Col 3!)
export function clipWash(q) {
  const p = clipSit(frac(q * 2));
  const active = hold4(q, 0.05, 0.16, 0.84, 0.96);
  const cyc = frac(clamp((q - 0.12) / 0.76) * 2);
  const lick = hold4(cyc, 0.0, 0.18, 0.32, 0.48);
  const sweep = clamp((cyc - 0.40) / 0.54);
  const arc = sin(PI * sweep);
  const earBrush = bump(sweep, 0.48, 0.20);

  p.chest.y += 1.5 * active;
  p.head.x  -= 1.6 * active - 1.2 * lick;
  p.head.y  -= (2.5 * active + 1.8 * lick - 2.0 * arc);
  p.head.z  += 2.2 * active + 1.2 * lick;
  p.head.yaw  -= (12 * active - 6 * lick) * DEG;
  p.head.pitch += (10 * active + 10 * lick - 6 * arc) * DEG;
  p.head.roll  += (10 * active + 8 * arc) * DEG;

  // Raise right front paw (-X = viewer's left in Pose 6!) to chest/cheek
  const lickPos = V3(-9.5, 27.5, 24.5);
  const wipePos = V3(-15.5 + 3.0 * sweep, 34.0 + 10.0 * arc, 18.5 + 3.5 * cos(PI * sweep));
  const goal = lerp3(wipePos, lickPos, lick);
  p.legFR.x = mix(p.legFR.x, goal.x, active);
  p.legFR.y = mix(p.legFR.y, goal.y, active);
  p.legFR.z = mix(p.legFR.z, goal.z, active);
  p.legFR.curl = (0.35 + 0.45 * lick + 0.3 * arc) * active;

  p.earR.pitch += 32 * DEG * earBrush * active;
  p.earR.splay += 14 * DEG * earBrush * active;
  p.eyes.open = 1 - (0.85 * arc + 0.35 * lick) * active;
  p.eyes.happy = (0.75 * arc + 0.3 * lick) * active;
  p.mouth.open = 0.34 * lick * active;
  p.mouth.blush = 0.45 * active;
  return p;
}

// 19. KNEAD: blissful biscuit-making with happy crescent eyes & floating hearts (PawCursor)
export function clipKnead(q) {
  const p = Pose.clone(IDLE_0);
  const active = hold4(q, 0.05, 0.16, 0.84, 0.96);
  const wave = sinC(q * 4);
  const left = max(0, wave), right = max(0, -wave);
  p.pelvis.y = 25.5 + 1.8 * active;
  p.chest.y  = 18.5 - 2.0 * active + 1.4 * abs(wave);
  p.head.y   = 37.5 - 2.2 * active + 1.2 * abs(wave);
  p.head.z   = 21.8;
  p.head.pitch = 10 * DEG * active;
  p.head.roll  = 9 * DEG * wave * active;
  p.chest.roll = 11 * DEG * wave * active;
  p.legFL = {x: 8.2,  y: 10.5 * left * active,  z: 18.5 + 4.8 * left * active,  curl: (0.2 + 0.75 * left) * active};
  p.legFR = {x: -8.2, y: 10.5 * right * active, z: 18.5 + 4.8 * right * active, curl: (0.2 + 0.75 * right) * active};
  p.tail.lift = 68 * DEG;
  p.tail.side = 15 * DEG * wave;
  p.tail.curlSide = 26 * DEG * sinC(q * 2);
  p.eyes.open = 1 - 0.88 * active;
  p.eyes.happy = 0.9 * active;
  p.mouth.blush = 0.75 * active;
  p.fx.hearts = 0.55 * hold4(q, 0.16, 0.30, 0.74, 0.90);
  p.fx.phase = q * 2;
  return p;
}

// 20. PET: affectionate head-scritch purring reaction (closes eyes into ︵ ︵, leans cheek, floats hearts!)
export function clipPet(q, lean = 0, sitting = true) {
  const p = sitting ? clipSit(q) : clipIdle(q);
  const sway = sinC(q);
  const purr = sinC(q * 6);
  p.chest.y += 1.6 + 0.45 * purr;
  p.head.x  += 3.2 * lean + 1.0 * sway;
  p.head.y  += 2.0 + 0.4 * purr;
  p.head.z  += 1.8;
  p.head.yaw  -= 10 * DEG * lean;
  p.head.pitch -= 11 * DEG;
  p.head.roll  += (15 * lean + 5 * sway) * DEG;
  p.earL.splay += 12 * DEG; p.earR.splay += 12 * DEG;
  p.earL.pitch += 10 * DEG; p.earR.pitch += 10 * DEG;
  p.root.squash = 1 + 0.02 * purr;
  p.eyes.open = 0.10;
  p.eyes.happy = 0.96;
  p.mouth.blush = 0.85;
  p.fx.hearts = 0.88;
  p.fx.phase = q * 1.5;
  return p;
}

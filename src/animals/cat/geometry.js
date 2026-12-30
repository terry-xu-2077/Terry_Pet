import { TAIL_BONES, TAIL_SEGS, limbs } from './skeleton.js';
import { PART_TRUNK, PART_SKULL, PART_EAR_L, PART_EAR_R, PART_LEG, PART_TIP, PART_TAIL } from './parts.js';
import { addBall, addOval } from '../../engine/render/surface.js';
import {
  DEG, clamp, mix, ramp, add3, sub3, mul3, dot3, len3, lerp3, bez3, CAM_AXES, xfAxes,
  xfAxesXYZ, turnAxes
} from '../../engine/math.js';
const {sin, cos, sqrt, abs, max, pow} = Math;

const cheeks = {radius: 8.2, accepts: id => id === PART_SKULL};

// Floor-flattening plush sphere ("mochi resting on table" effect for sit/loaf/sleep!)
function addPlushRound(s, rig, center, r, part) {
  const y = dot3(center, CAM_AXES.up) - rig.pose.root.y;
  if (y < r - 0.3 && part < PART_TAIL) {
    const f = clamp(y / r, 0.28, 1);
    const rw = r * pow(f, 0.24);
    addOval(s, center, CAM_AXES, rw, r * f, rw, part);
  } else {
    addBall(s, center, r, part);
  }
}

// Smooth Catmull-Rom spline interpolation for rendering silky curves from sparse control bones
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * (
    (2 * b) +
    (-a + c) * t +
    (2 * a - 5 * b + 4 * c - d) * t2 +
    (-a + 3 * b - 3 * c + d) * t3
  );
  return {x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y), z: f(p0.z, p1.z, p2.z, p3.z)};
}

export function buildCatSurface(s, rig, coat) {
  const p = rig.pose;
  const {joints, axes} = rig;
  const stand = rig.stand;

  // 1. Tail: 6 control bones interpolated smoothly via Catmull-Rom into TAIL_SEGS + 1 plush spheres
  const ctrlPts = Array.from({length: TAIL_BONES + 1}, (_, b) => joints['tail' + b]);
  for (let i = 0; !coat?.customTail && i <= TAIL_SEGS; i++) {
    const u = i / TAIL_SEGS;
    const f = u * TAIL_BONES;
    const b = Math.min(TAIL_BONES - 1, f | 0);
    const t = f - b;
    const p0 = ctrlPts[Math.max(0, b - 1)];
    const p1 = ctrlPts[b];
    const p2 = ctrlPts[Math.min(TAIL_BONES, b + 1)];
    const p3 = ctrlPts[Math.min(TAIL_BONES, b + 2)];
    const pt = catmullRom(p0, p1, p2, p3, t);
    const r = mix(2.85, 3.45, pow(u, 0.65)) * (coat?.tailWidth ?? 1);
    addBall(s, pt, r, PART_TAIL + i);
  }

  // 2. Plump mochi torso & smooth neck bridge
  const wScale = clamp(pow(26.5 / rig.spanLen, 0.24), 0.94, 1.14) * (coat?.bodyWidth ?? 1);
  const ha = (15.2 + 4.4 * stand) * wScale;
  const waist = (15.0 + 4.4 * stand + 1.8 * rig.rolled) * wScale;
  const shoulder = (14.4 + 1.4 * stand) * wScale;
  const ctrl = add3(mul3(joints.spine, 2), lerp3(joints.pelvis, joints.chest, 0.5), -1);
  const bodyBalls = [];
  for (let i = 0; !coat?.headOnly && i <= 20; i++) {
    const t = i / 20;
    const r = mix(mix(ha, waist, t), mix(waist, shoulder, t), t);
    const c = bez3(joints.pelvis, ctrl, joints.chest, t);
    addPlushRound(s, rig, c, r, PART_TRUNK);
    if (i >= 6) bodyBalls.push({c, r});
  }
  const scruff = ramp(p.root.y, 6, 20) * ramp(-p.legBL.y, 2, 7);
  let neckCtrl = add3(lerp3(joints.chest, joints.head, 0.44), xfAxes(axes.root, rig.forward), 2.5);
  if (scruff > 0.01) neckCtrl = add3(neckCtrl, axes.root.up, 8.5 * scruff);
  for (let i = 1; !coat?.headOnly && i < 14; i++) {
    const t = i / 14;
    const c = bez3(joints.chest, neckCtrl, joints.head, t);
    const r = mix(shoulder, 11.8 + 1.2 * stand, sqrt(t));
    addPlushRound(s, rig, c, r, PART_TRUNK);
    bodyBalls.push({c, r});
  }
  if (!coat?.headOnly && scruff > 0.02) {
    const scruffBase = add3(lerp3(joints.chest, joints.head, 0.22), axes.root.up, 11.5 * scruff);
    for (let i = 0; i <= 3; i++) {
      const u = i / 3;
      addBall(s, add3(scruffBase, axes.root.up, u * 7.5 * scruff), mix(7.6, 4.0, u) * scruff, PART_TRUNK);
    }
  }

  // 3. Four short chubby limbs + rounded pill paws (slenderer in front when seated so cream pear hips frame them!)
  const sitSlim = 1 - 0.22 * ramp(p.pelvis.y, 18.5, 13.5) * ramp(abs(p.root.roll), 0.6, 0.15);
  for (const [i, {name, front: isFront}] of limbs.entries()) {
    if (coat?.headOnly || coat?.customLegs) continue;
    const slim = isFront ? sitSlim : 1;
    const anchor = isFront ? joints.chest : joints.pelvis;
    const a = lerp3(joints[name], anchor, 0.24);
    const b = joints[name + 'Paw'];
    const hinge = joints[name + 'Knee'];
    const rThigh = (isFront ? 9.8 + 0.6 * stand : 11.2 + 1.4 * stand) * slim;
    const rElbow = (isFront ? 6.3 : 7.1 + 0.8 * stand) * slim;
    const steps = max(14, (len3(sub3(b, a)) * 0.85) | 0);
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const r = mix(mix(rThigh, rElbow, t), mix(rElbow, 4.9 * slim, t), t);
      addPlushRound(s, rig, bez3(a, hinge, b, t), r, PART_LEG + i);
    }
    addOval(s, joints[name + 'Toe'], axes[name + 'Toe'], 5.1 * slim, 4.5 * slim, 6.5 * slim, PART_TIP + i);
  }

  // 4. Seated / Loaf haunch spread (wide cream flat-bottomed pear haunches framing the neat central front paws!)
  const sitAmt = ramp(p.pelvis.y, 18.5, 13.5) * ramp(abs(p.root.roll), 0.6, 0.15);
  if (!coat?.headOnly && sitAmt > 0.02) {
    for (const side of [1, -1]) {
      const hMid = add3(add3(add3(joints.pelvis, axes.root.side, side * 11.4 * sitAmt), CAM_AXES.up, -3.5 * sitAmt), axes.root.nose, 3.5 * sitAmt);
      addPlushRound(s, rig, hMid, 12.2 * sitAmt, PART_TRUNK);
      const hLow = add3(add3(add3(joints.pelvis, axes.root.side, side * 13.2 * sitAmt), CAM_AXES.up, -7.8 * sitAmt), axes.root.nose, 5.5 * sitAmt);
      addPlushRound(s, rig, hLow, 9.8 * sitAmt, PART_TRUNK);
    }
  }

  // 5. Smooth, plump horizontal mochi head (eliminates temple pinch!)
  const hs = rig.headSize;
  const cheekW = coat?.cheeks ?? 1;
  const crownC = add3(joints.head, axes.head.up, 0.9 * hs);
  const cheekC = add3(add3(joints.head, axes.head.up, -1.8 * hs), axes.head.nose, 0.5 * hs);
  addOval(s, crownC, axes.head, 22.4 * hs, 17.4 * hs, 19.6 * hs, PART_SKULL, cheeks);
  addOval(s, cheekC, axes.head, 23.6 * hs * cheekW, 15.4 * hs, 19.8 * hs, PART_SKULL, cheeks);
  if (p.fx.cheeks) {
    const puff = p.fx.cheeks * hs;
    for (const sign of [-1,1]) {
      const cheek = add3(joints.head, xfAxesXYZ(axes.head, sign*16*hs, -6*hs, 8*hs));
      addOval(s, cheek, axes.head, 15*puff, 12*puff, 11*puff, PART_SKULL, cheeks);
    }
  }
  rig.neckGeom = {
    headOvals: [
      {cy: 0.9 * hs, cz: 0, rx: 22.4 * hs, ry: 17.4 * hs, rz: 19.6 * hs},
      {cy: -1.8 * hs, cz: 0.5 * hs, rx: 23.6 * hs * cheekW, ry: 15.4 * hs, rz: 19.8 * hs}
    ],
    bodyBalls
  };

  // 6. Plump 3D rounded-triangle ears angled 34° outward so inner-ear triangle reads cleanly in BOTH 0° front and 90° profile!
  const earFrames = [null, null];
  const earBases  = [null, null];
  for (const [sign, partId, idx] of [[1, PART_EAR_L, 0], [-1, PART_EAR_R, 1]]) {
    const ep = sign > 0 ? p.earL : p.earR;
    const fold = ep.pitch || 0;
    const splay = (ep.splay || 0) + 0.18;
    const es = hs * 0.96;
    const eAxes = turnAxes(axes.head, sign * 34 * DEG, fold, -splay * sign);
    earFrames[idx] = eAxes;
    earBases[idx] = add3(joints.head, mul3(xfAxesXYZ(axes.head, 12.2 * sign, 13.4, -0.6), es));
    if (coat?.customEars) continue;
    for (let n = 0; n <= 16; n++) {
      const u = n / 16;
      const height = 15.2 * (1 - u) * (coat?.earHeight ?? 1);
      const fan = 1 - pow(1 - u, 1.55);
      const radW = es * (2.2 + 7.0 * pow(fan, 0.85));
      const lx = 13.4 - fan * 1.3 + height * sin(splay);
      const ly = 13.4 + height * cos(splay) * cos(fold);
      const lz = -0.6 - height * sin(fold);
      const origin = add3(joints.head, mul3(xfAxesXYZ(axes.head, lx * sign, ly, lz), es));
      addOval(s, origin, eAxes, radW, (2.2 + fan * 2.3) * es, (2.5 + 4.3 * fan) * es, partId);
    }
  }
  rig.earFrames = earFrames;
  rig.earBases  = earBases;
}

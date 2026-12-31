import {pendants} from './collection.js';
import {pendant} from './novelty.js';
import {frame, applyCenteredFit, oval, ball} from './geometry.js';
import {TAU, V3, dot3, add3, sub3, mul3, nrm3, lerp3, cross3, invAxes} from '../engine/math.js';
const {sin, cos, sqrt, hypot, min, max} = Math;

function bow(s, neck, [ribbon, knot]) {
  for (const d of [-1, 1]) {
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      oval(s, ribbon, neck, d * (1 + 7.2 * t), 0.35 * t, -1.2 * t, 2.2, 2.2 + 3.4 * t, 2.5);
    }
  }
  oval(s, knot, neck, 0, 0, 1.5, 3.2, 3.4, 2.5);
}

function bell(s, neck, [strap, gold]) {
  ball(s, neck, 0, 0.5, 1, 2.4, gold);
  ball(s, neck, 0, -4.2, 1.4, 5, gold);
  oval(s, gold, neck, 0, -3.5, 1.4, 5.5, 1, 5.5);
  oval(s, strap, neck, 0, -5, 6.35, 1.15, 1.1, 0.56);
  oval(s, strap, neck, 0, -6.7, 5.7, 0.53, 2, 0.8);
}

function clover(s, neck, [leaf, center]) {
  for (let i = 0; i < 4; i++) {
    const lobe = neck.offset(0, -1, 1.3, 0, 0, (i + 0.5) * TAU / 4);
    for (const d of [-1, 1]) {
      const half = lobe.offset(d * 1.32, 4, 0, 0, 0, -d * 0.38);
      oval(s, leaf, half, 0, 0, 0, 1.95, 3.5, 1.65);
    }
  }
  ball(s, neck, 0, -1, 3, 2.05, center);
}

function headSurface(ovals, dx, dy, dz) {
  let tMax = 0;
  for (let i = 0; i < ovals.length; i++) {
    const {cy, cz, rx, ry, rz} = ovals[i];
    const ax = dx / rx, ay = dy / ry, az = dz / rz;
    const A = ax * ax + ay * ay + az * az;
    const B = (dy * cy) / (ry * ry) + (dz * cz) / (rz * rz);
    const C = (cy * cy) / (ry * ry) + (cz * cz) / (rz * rz) - 1;
    const t = (B + sqrt(max(0, B * B - A * C))) / A;
    if (t > tMax) tMax = t;
  }
  return V3(dx * tMax, dy * tMax, dz * tMax);
}

function bodySDF(balls, ovals, p) {
  let best = 1e9;
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    const d = hypot(p.x - b.x, p.y - b.y, p.z - b.z) - b.r;
    if (d < best) best = d;
  }
  for (let i = 0; i < ovals.length; i++) {
    const o = ovals[i];
    const dx = p.x - o.cx, dy = p.y - o.cy, dz = p.z - o.cz;
    const q = hypot(
      dx * o.ux + dy * o.uy + dz * o.uz,
      dx * o.vx + dy * o.vy + dz * o.vz,
      dx * o.wx + dy * o.wy + dz * o.wz
    );
    const d = (q - 1) * o.minR;
    if (d < best) best = d;
  }
  return best;
}

function sampleNeckSeam(head, geom, delta, count) {
  const balls = [];
  for (const b of geom.bodyBalls) {
    const lc = invAxes(head.axes, sub3(b.c, head.origin));
    const lim = b.r + 30;
    if (lc.x * lc.x + lc.y * lc.y + lc.z * lc.z <= lim * lim) balls.push({x: lc.x, y: lc.y, z: lc.z, r: b.r});
  }
  const ovals = [];
  if (geom.bodyOvals) {
    for (const o of geom.bodyOvals) {
      const lc = invAxes(head.axes, sub3(o.c, head.origin));
      const u = invAxes(head.axes, o.axes.side);
      const v = invAxes(head.axes, o.axes.up);
      const w = invAxes(head.axes, o.axes.nose);
      ovals.push({
        cx: lc.x, cy: lc.y, cz: lc.z,
        ux: u.x / o.rx, uy: u.y / o.rx, uz: u.z / o.rx,
        vx: v.x / o.ry, vy: v.y / o.ry, vz: v.z / o.ry,
        wx: w.x / o.rz, wy: w.y / o.rz, wz: w.z / o.rz,
        minR: min(o.rx, o.ry, o.rz)
      });
    }
  }

  const upDir = nrm3(mul3(delta, -1), V3(0, 1, 0));
  const right = nrm3(cross3(upDir, V3(0, 0, 1)), V3(1, 0, 0));
  const fwd = nrm3(cross3(right, upDir), V3(0, 0, 1));
  const evalAt = (rad, phi) => {
    const cp = cos(phi), sp = sin(phi);
    return headSurface(geom.headOvals, rad.x * cp + upDir.x * sp, rad.y * cp + upDir.y * sp, rad.z * cp + upDir.z * sp);
  };

  const pts = [];
  for (let k = 0; k < count; k++) {
    const ang = (k * TAU) / count;
    const rad = add3(mul3(fwd, cos(ang)), right, sin(ang));
    let lo = -1.42, hi = 1.15;
    let pLo = evalAt(rad, lo);
    let dLo = bodySDF(balls, ovals, pLo);
    let pHit;
    if (dLo < 0) {
      for (let it = 0; it < 7; it++) {
        const mid = (lo + hi) * 0.5;
        if (bodySDF(balls, ovals, evalAt(rad, mid)) < 0) lo = mid;
        else hi = mid;
      }
      pHit = evalAt(rad, (lo + hi) * 0.5);
    } else {
      let bestD = dLo;
      pHit = pLo;
      for (let s = 1; s <= 6; s++) {
        const p = evalAt(rad, lo + (hi - lo) * (s / 6));
        const d = bodySDF(balls, ovals, p);
        if (d < bestD) { bestD = d; pHit = p; }
      }
    }
    const out = nrm3(add3(nrm3(pHit), rad, 0.35));
    pts.push(add3(pHit, out, 0.95));
  }

  return pts;
}

function smoothSeam(pts) {
  const count = pts.length;
  // One cyclic Laplacian pass keeps the band taut and smooth across sharp pose creases.
  const smooth = [];
  for (let k = 0; k < count; k++) {
    const a = pts[(k + count - 1) % count];
    const b = pts[k];
    const c = pts[(k + 1) % count];
    smooth.push(V3(
      a.x * 0.2 + b.x * 0.6 + c.x * 0.2,
      a.y * 0.2 + b.y * 0.6 + c.y * 0.2,
      a.z * 0.2 + b.z * 0.6 + c.z * 0.2
    ));
  }
  return smooth;
}

// On a short-necked body, trace the outside of the chest and throat above
// the arm sockets. The band dips only in front, rising towards the nape.
function sampleCollar(mount) {
  const shapes = mount.solids.map(({c, axes, rx, ry, rz}) => {
    const local = v => V3(dot3(v, axes.side) / rx, dot3(v, axes.up) / ry, dot3(v, axes.nose) / rz);
    const o = local(sub3(mount.origin, c));
    return {o, local, k:dot3(o, o) - 1};
  });
  const count = 32;
  return Array.from({length:count}, (_, i) => {
    const t = TAU * i / count, z = cos(t);
    // A continuous slope avoids a kink where the strap crosses the shoulder.
    const slope = -z * (0.21 + 0.095 * z + 0.13 * z * z);
    const dir = V3(sin(t), slope, z);
    const ray = add3(add3(mul3(mount.axes.side, dir.x), mount.axes.up, slope), mount.axes.nose, z);
    let radius = 0;
    for (const {o, local, k} of shapes) {
      const v = local(ray), a = dot3(v, v), b = dot3(o, v);
      const disc = b * b - a * k;
      if (disc >= 0) radius = max(radius, (sqrt(disc) - b) / a);
    }
    return mul3(dir, radius + 0.7);
  });
}

export function buildNeck(s, rig, choice, colors, _pet, fit) {
  const mount = rig.collar;
  const rawHead = mount ? frame(mount.origin, mount.axes) : frame(rig.joints.head, rig.axes.head);
  const chest = rig.joints.body ?? rig.joints.chest;
  const delta = invAxes(rawHead.axes, sub3(chest, rawHead.origin));
  const strap = choice === 'clover' ? colors[2] : colors[0];
  const seam = smoothSeam(mount ? sampleCollar(mount) : sampleNeckSeam(rawHead, rig.neckGeom, delta, 20));
  const pivot = seam.reduce((center, point) => add3(center, point, 1 / seam.length), V3());
  const head = applyCenteredFit(rawHead, fit, [pivot.x, pivot.y, pivot.z]);
  const rTube = mount ? 1.85 : 2.45;
  const n = seam.length;
  for (let k = 0; k < n; k++) {
    const a = seam[k], b = seam[(k + 1) % n];
    for (let j = 0; j < 3; j++) {
      const p = lerp3(a, b, j / 3);
      ball(s, head, p.x, p.y, p.z, rTube, strap);
    }
  }
  const front = seam[0];
  const charm = head.offset(front.x, front.y - 0.5, front.z + 1.8, 0, -0.22);
  if (Object.hasOwn(pendants,choice)) return pendant(s,rig,charm,choice,colors,_pet,fit);
  if (choice === 'bow') bow(s, charm, colors);
  if (choice === 'bell') bell(s, charm, colors);
  if (choice === 'clover') clover(s, charm, colors);
}

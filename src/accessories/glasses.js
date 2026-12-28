import {frame} from './geometry.js';
import {addBall, addOval} from '../engine/render/surface.js';
import {lerp3, sub3, nrm3, cross3, len3, TAU} from '../engine/math.js';

// The same rigid pair turns with every head. Only the seat and temple length vary.
const halfSpacing = 12, radius = 10.1;
// Both rims and the bridge lie in one plane in head coordinates.
const ring = Array.from({length:32}, (_, i) => {
  const t = TAU * i / 32;
  return {x:halfSpacing + radius * Math.cos(t), y:radius * Math.sin(t)};
});
const fits = {
  猫:   {y:2.65, z:21.7, width:24.9},
  鸭:   {y:2.4, z:19.15, width:21},
  青蛙: {y:14.15, z:21.5, width:25.5}
};

function rod(s, a, b, up, size, part) {
  const delta = sub3(b, a);
  const nose = nrm3(delta), side = nrm3(cross3(up, nose));
  addOval(s, lerp3(a, b, 0.5), {side, up:nrm3(cross3(nose, side)), nose},
    size, size, len3(delta) * 0.59 + 1.1, part);
}

export function buildGlasses(s, rig, choice, [rim, hinge], pet) {
  rig.glasses = true;
  const {y, z, width} = fits[pet.species];
  const base = frame(rig.joints.head, rig.faceAxes ?? rig.axes.head);
  const bridge = base.at(0, y + 1.45, z);
  for (const d of [-1, 1]) {
    const points = ring.map(p => base.at(d * p.x, y + p.y, z));
    for (let i = 0; i < points.length; i++) {
      rod(s, points[i], points[(i + 1) % points.length], base.axes.nose, 1.02, rim);
    }
    rod(s, points[points.length / 2], bridge, base.axes.up, 1.05, rim);
    const outer = points[3];
    const corner = base.at(d * (width - 0.8), y + 5.4, 9);
    const end = base.at(d * width, y - 0.5, -3);
    rod(s, outer, corner, base.axes.up, 1.14, rim);
    rod(s, corner, end, base.axes.up, 1.14, rim);
    addBall(s, corner, 1.05, rim);
    addBall(s, outer, 1.42, hinge);
  }
  addBall(s, bridge, 0.96, rim);
}

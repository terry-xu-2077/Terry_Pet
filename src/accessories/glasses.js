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

// Oversized Wayfarer-style dark sunglasses matching reference proportions.
function sunglasses(s, base, {y, z, width}, [frameCol, shine], species) {
  // Lift sunglasses higher onto the brow/eye line (~1 cat-eye height higher than wire rims).
  const sy = y + (species === '青蛙' ? 3.2 : species === '鸭' ? 4.4 : 5.15);
  const wide = species === '鸭' ? 23.2 : species === '青蛙' ? 26.8 : 25.8;
  const lensX = wide * 0.48;
  const lensW = wide * 0.45;
  const lensH = species === '青蛙' ? 8.4 : 8.0;
  const browY = sy + lensH * 0.72;
  const frontZ = z + 0.8;

  // Flat straight thick brow bar spanning the full width (with crisp outer Wing corners)
  const leftEnd = base.at(-wide, browY, frontZ);
  const rightEnd = base.at(wide, browY, frontZ);
  rod(s, leftEnd, rightEnd, base.axes.up, 2.35, frameCol);
  for (const d of [-1, 1]) {
    // Wing corners extending slightly past the temples
    addBall(s, base.at(d * wide, browY, frontZ), 2.3, frameCol);
    // Bold rounded-trapezoid dark lens (slightly wider at top, gently tapered at bottom)
    addOval(s, base.at(d * lensX, sy + 1.4, frontZ), base.axes, lensW, lensH * 0.76, 2.0, frameCol);
    addOval(s, base.at(d * (lensX * 0.96), sy - 2.6, frontZ), base.axes, lensW * 0.82, lensH * 0.62, 1.9, frameCol);
    // Diagonal white reflection streak on the front of each lens
    const glintTop = base.at(d * lensX + 1.8, sy + 4.4, frontZ + 1.35);
    const glintBot = base.at(d * lensX - 2.2, sy - 4.0, frontZ + 1.35);
    rod(s, glintTop, glintBot, base.axes.nose, 1.25, shine);
    // Thick temples reaching back along the sides of the head
    const outer = base.at(d * (wide - 1.2), browY - 0.6, frontZ - 0.5);
    const corner = base.at(d * (width - 0.4), sy + 5.6, 8.5);
    const end = base.at(d * width, sy - 0.5, -3.5);
    rod(s, outer, corner, base.axes.up, 1.85, frameCol);
    rod(s, corner, end, base.axes.up, 1.65, frameCol);
  }
}

export function buildGlasses(s, rig, choice, colors, pet) {
  rig.glasses = true;
  const fit = fits[pet.species];
  const base = frame(rig.joints.head, rig.faceAxes ?? rig.axes.head);
  if (choice === 'sunglasses') {
    sunglasses(s, base, fit, colors, pet.species);
    return;
  }
  const [rim, hinge] = colors;
  const {y, z, width} = fit;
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

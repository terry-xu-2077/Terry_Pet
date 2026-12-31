import {masks} from './collection.js';
import {facePiece} from './novelty.js';
import {frame, applyFit, applyCenteredFit, oval, ball} from './geometry.js';
import {addOval} from '../engine/render/surface.js';
import {lerp3, sub3, nrm3, cross3, len3, TAU, DEG} from '../engine/math.js';

// The same rigid pair turns with every head. Only the seat and temple length vary.
const halfSpacing = 12, radius = 10.1;
// Both rims and the bridge lie in one plane in head coordinates.
const ring = Array.from({length:32}, (_, i) => {
  const t = TAU * i / 32;
  return {x:halfSpacing + radius * Math.cos(t), y:radius * Math.sin(t)};
});
const fits = {
  猫:   {y:2.65, z:21.7, width:24.9},
  小鸡: {y:1, z:19.4, width:21},
  玄凤鹦鹉: {y:2.4, z:19.8, width:21},
  鸭:   {y:2.4, z:19.15, width:21},
  青蛙: {y:14.15, z:21.5, width:25.5},
  仓鼠: {y:2.8, z:17.2, width:19.5}
};

function rod(s, a, b, up, size, part) {
  const delta = sub3(b, a);
  const len = len3(delta);
  const nose = nrm3(delta), side = nrm3(cross3(up, nose));
  addOval(s, lerp3(a, b, 0.5), {side, up:nrm3(cross3(nose, side)), nose},
    size, size, len * 0.5 + Math.min(1.0, len * 0.09 + 0.4), part);
}

// Oversized Wayfarer-style dark sunglasses matching reference proportions.
function sunglasses(s, base, {y, z, width}, [frameCol, shine], species) {
  // Lift sunglasses higher onto the brow/eye line (~1 cat-eye height higher than wire rims).
  const sy = y + (species === '青蛙' ? 3.2 : species === '仓鼠' ? 3.0 : species === '鸭' ? 4.4 : 5.15);
  const wide = species === '鸭' ? 23.2 : species === '仓鼠' ? 21.8 : species === '青蛙' ? 26.8 : 25.8;
  const lensX = wide * 0.48;
  const lensW = wide * 0.45;
  const lensH = species === '青蛙' ? 8.4 : 8.0;
  const browY = sy + lensH * 0.72;
  const frontZ = z + 0.8;

  // Flat straight thick brow bar spanning the full width (with crisp outer Wing corners)
  const sc = base.scale ?? 1;
  const leftEnd = base.at(-wide, browY, frontZ);
  const rightEnd = base.at(wide, browY, frontZ);
  rod(s, leftEnd, rightEnd, base.axes.up, 2.35 * sc, frameCol);
  for (const d of [-1, 1]) {
    // Wing corners extending slightly past the temples
    ball(s, base, d * wide, browY, frontZ, 2.3, frameCol);
    // Bold rounded-trapezoid dark lens (slightly wider at top, gently tapered at bottom)
    oval(s, frameCol, base, d * lensX, sy + 1.4, frontZ, lensW, lensH * 0.76, 2.0);
    oval(s, frameCol, base, d * (lensX * 0.96), sy - 2.6, frontZ, lensW * 0.82, lensH * 0.62, 1.9);
    // Diagonal white reflection streak on the front of each lens
    const glintTop = base.at(d * lensX + 1.8, sy + 4.4, frontZ + 1.35);
    const glintBot = base.at(d * lensX - 2.2, sy - 4.0, frontZ + 1.35);
    rod(s, glintTop, glintBot, base.axes.nose, 1.25 * sc, shine);
    // Thick temples reaching smoothly back from the brow hinge along the sides of the head
    const outer = base.at(d * (wide - 1.6), browY - 0.2, frontZ);
    const corner = base.at(d * (width - 0.2), browY - 0.5, 6.5);
    const end = base.at(d * width, browY - 5.2, -4.0);
    rod(s, outer, corner, base.axes.up, 1.9 * sc, frameCol);
    rod(s, corner, end, base.axes.up, 1.7 * sc, frameCol);
    ball(s, base, d * (wide - 1.6), browY - 0.2, frontZ, 2.0, frameCol);
    ball(s, base, d * (width - 0.2), browY - 0.5, 6.5, 1.85, frameCol);
  }
}

const SPECIES_FACE_FITS = {
  猫: {
    sunglasses: {y: -2.2}
  },
  仓鼠: {
    glasses: {y: -1.8, z: 2.4, pitch: -18}
  },
  青蛙: {
    sunglasses: {y: -7.8, z: -2.4, pitch: -2},
    glasses:    {y: -7.6, z: 3.8,  pitch: -16}
  }
};

export function buildGlasses(s, rig, choice, colors, pet, fit) {
  rig.glasses = true;
  let fitSpec = fits[pet.species] ?? fits.猫;
  if(pet.id==='crab') {
    const y=29+rig.pose.eyes.lookY-1.5*(1-rig.pose.eyes.open);
    fitSpec={y:y*rig.headSize-(choice==='sunglasses'?5:0),z:14,width:19};
  }
  let base = frame(rig.joints.head, rig.faceAxes ?? rig.axes.head);
  base = applyFit(base, SPECIES_FACE_FITS[pet.species]?.[choice]);
  const {y, z, width} = fitSpec;
  const pivot = {
    patch: [10, y, z],
    blush: [0, y - 7, z - 6],
    moustache: [0, y - 7, z + 4],
    visor: [0, y, z],
    sunglasses: [0, y + 5, (z + 1) / 2]
  }[choice] ?? [0, y, (z + 3) / 2];
  base = applyCenteredFit(base, fit, pivot);
  rig.glassesAxes = base.axes;
  if (Object.hasOwn(masks,choice)) return facePiece(s,base,choice,colors,fitSpec);
  if (choice === 'sunglasses') {
    sunglasses(s, base, fitSpec, colors, pet.species);
    return;
  }
  const [rim, hinge] = colors;
  const sc = base.scale ?? 1;
  const bridge = base.at(0, y + 1.45, z);
  for (const d of [-1, 1]) {
    const points = ring.map(p => base.at(d * p.x, y + p.y, z));
    for (let i = 0; i < points.length; i++) {
      rod(s, points[i], points[(i + 1) % points.length], base.axes.nose, 1.02 * sc, rim);
    }
    rod(s, points[points.length / 2], bridge, base.axes.up, 1.05 * sc, rim);
    const outer = points[3];
    const corner = base.at(d * (width - 0.8), y + 5.4, 9);
    const end = base.at(d * width, y - 0.5, -3);
    rod(s, outer, corner, base.axes.up, 1.14 * sc, rim);
    rod(s, corner, end, base.axes.up, 1.14 * sc, rim);
    ball(s, base, d * (width - 0.8), y + 5.4, 9, 1.05, rim);
    ball(s, base, d * ring[3].x, y + ring[3].y, z, 1.42, hinge);
  }
  ball(s, base, 0, y + 1.45, z, 0.96, rim);
}

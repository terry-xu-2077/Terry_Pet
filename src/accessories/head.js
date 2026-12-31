import {hats} from './collection.js';
import {noveltyHat} from './novelty.js';
import {frame, applyFit, applyCenteredFit, planeY, oval, ball, flower} from './geometry.js';
import {addMesh} from '../engine/render/surface.js';
import {TAU, DEG} from '../engine/math.js';

export function buildFlowers(s, rig, side, colors, _pet, fit) {
  // Use the actual ear frames, including breed-specific placement and ear flicks.
  for (const i of [0, 1]) {
    if (side !== 'both' && side !== (i ? 'right' : 'left')) continue;
    const ear = frame(rig.earBases[i], rig.earFrames[i]);
    const sign = i ? -1 : 1;
    const f = fit && {...mirrorFlowerFit(fit, sign), legacy: mirrorFlowerFit(fit.legacy, sign)};
    flower(s, applyCenteredFit(ear.offset(sign * 1.4, 3, 7.3, -sign * 0.21, -0.18), f, [0, 0, 0]), colors, 8.3);
  }
}

function mirrorFlowerFit(fit, sign) {
  return fit && {...fit, x: sign * (fit.x || 0), yaw: sign * (fit.yaw || 0), roll: sign * (fit.roll || 0)};
}

// Terminate the crown at the brim, which closes the cut from underneath.
function brimPlane(top, height) {
  return planeY(top, height);
}

function cap(s, head, [crown, panel, brim]) {
  // Backwards baseball cap with a short strap and a rear-facing visor.
  const top = head.offset(0, 14, 0, -0.52, -0.09, 0.08);
  const plane = brimPlane(top, -2.2);
  oval(s, crown, top, 0, 0, 0, 20.8, 12.7, 18.7, plane);
  oval(s, panel, top, 0, 1.3, 6, 16, 11.55, 13.6, plane);
  oval(s, brim, top, 0, -2.2, 0, 21.7, 1.85, 20.1);
  oval(s, brim, top.offset(0, -3.2, -16, 0, -0.13), 0, 0, 0, 18.6, 1.95, 15.2);
  oval(s, brim, top, 0, 0.6, 19, 6.6, 3.9, 1.25);
  oval(s, crown, top, 0, -1.2, 20, 6, 1.15, 0.9);
  oval(s, brim, top, 0, 12.4, 0, 2.7, 1.6, 2.7);
}

function straw(s, head, [straw, ribbon, petals, center], roll = 0.17) {
  const top = head.offset(0, 12.8, 0, 0, -0.21, roll);
  oval(s, straw, top, 0, 0, 0, 27.1, 2.4, 25.2);
  oval(s, straw, top, 0, 3.2, 0, 19.9, 11, 18.8, brimPlane(top, 0));
  oval(s, ribbon, top, 0, 4.2, 0, 20.85, 3.5, 19.75);
  flower(s, top.offset(12, 4.4, 17.2, 0.48, -0.26), [petals, center], 5.75);
}

function crown(s, head, [gold, lining], species) {
  const cat = species === '猫', frog = species === '青蛙', hamster = species === '仓鼠';
  const size = cat ? 0.82 : hamster ? 0.84 : 1;
  const base = head.offset(0, frog ? 14.7 : hamster ? 13.6 : cat ? 18.6 : 18, frog ? 1 : hamster ? 0.5 : 0, 0, frog ? -0.24 : hamster ? -0.22 : -0.4, 0);
  // Continuous 360-degree gold bottom band + smooth inner lining + five tapered points.
  oval(s, gold, base, 0, 2.4*size, 0, 10.7*size, 2.8*size, 10.7*size);
  oval(s, lining, base, 0, 3.8*size, 0, 8.2*size, 2.5*size, 8.2*size);
  for (let i = 0; i < 5; i++) {
    const panel = base.offset(0, 0, 0, TAU * i / 5);
    const wall = panel.offset(0, 3.2*size, 8*size, 0, 0.31);
    for (const inside of [true, false]) {
      const id = inside ? lining : gold;
      const face = wall.offset(0, (inside ? 0.42 : 0)*size, (inside ? -0.94 : 0)*size);
      if (!inside) oval(s, id, face, 0, 1*size, 0, 6.6*size, 4.5*size, 2.35*size);
      oval(s, id, face, 0, 5.2*size, 0, 3.2*size, 6.4*size, 1.9*size);
      for (const sign of [-1, 1]) {
        const edge = face.offset(sign*2.3*size, 5*size, 0, 0, 0, sign*0.415);
        oval(s, id, edge, 0, 0, 0, 1.4*size, 6.6*size, 1.4*size);
      }
    }
  }
}

// Tall flared top hat with wide oval brim and contrasting ribbon band (proportioned to duck reference).
function topHat(s, head, [body, ribbon], species, roll = 0.14) {
  const cat = species === '猫', frog = species === '青蛙', hamster = species === '仓鼠';
  const sc = cat ? 0.72 : hamster ? 0.78 : 1;
  const top = head.offset(0, frog ? 16.0 : hamster ? 14.2 : cat ? 19.2 : 13.6, frog ? -1.4 : hamster ? -0.5 : 0, 0, cat ? -0.32 : -0.20, cat ? 0.10 : roll);
  // Wide oval brim.
  oval(s, body, top, 0, 0, 0, (frog ? 29.5 : 31.5)*sc, 2.2*sc, (frog ? 25.0 : 28.8)*sc);
  // Contrasting ribbon band hugging the lower crown
  oval(s, ribbon, top, 0, 4.4*sc, 0, 18.6*sc, 3.4*sc, 17.6*sc);
  // Tall slightly flared cylinder built from stacked smooth ovals
  const layers = 6;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const rx = (17.6 + 3.4 * t) * sc;
    const rz = (16.6 + 3.2 * t) * sc;
    oval(s, body, top, 0, (4.2 + t * 22.8) * sc, 0, rx, 4.6*sc, rz);
  }
  // Crisp flat-rounded top cap
  oval(s, body, top, 0, 27.6*sc, 0, 20.6*sc, 2.4*sc, 19.4*sc);
}

// Concentric rings connect the top, rounded outer edge, and underside of the brim.
const cowboyBrim = (() => {
  const segments = 40;
  const profile = [
    [0.45, 1.9], [0.70, 1.9], [0.86, 1.9], [0.98, 1.65], [1, 0],
    [0.98, -1.65], [0.86, -1.9], [0.70, -1.9], [0.45, -1.9]
  ];
  const points = [0, 2.1, 0];
  const triangles = [];
  for (const [radius, thickness] of profile) {
    for (let i = 0; i < segments; i++) {
      const angle = i * TAU / segments;
      const x = radius * Math.cos(angle), z = radius * Math.sin(angle);
      const height = 0.2 + 12 * x ** 4 - 0.7 * z ** 2;
      points.push(x, height + thickness, z);
    }
  }
  const bottom = points.length / 3;
  points.push(0, -1.7, 0);
  const lastRing = bottom - segments;
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    triangles.push(0, 1 + next, 1 + i, bottom, lastRing + i, lastRing + next);
    for (let ring = 0; ring < profile.length - 1; ring++) {
      const a = 1 + ring * segments + i;
      const b = 1 + ring * segments + next;
      triangles.push(a, b, a + segments, b, b + segments, a + segments);
    }
  }
  return {points, indices: new Uint16Array(triangles)};
})();

// Western cowboy hat with a continuous saddle brim and tall pinched crown.
function cowboyHat(s, head, [body, band], species, roll = 0.08) {
  const cat = species === '猫', frog = species === '青蛙', hamster = species === '仓鼠';
  const sc = cat ? 0.76 : hamster ? 0.82 : frog ? 0.86 : 1;
  const top = head.offset(0, frog ? 17.6 : hamster ? 14.6 : cat ? 19.0 : 13.4, frog ? -2.2 : hamster ? -0.8 : 0, 0, cat ? -0.30 : frog ? -0.26 : -0.19, cat ? 0.06 : roll);
  const positions = new Float32Array(cowboyBrim.points.length);
  const width = 33 * sc, length = (frog ? 25 : 28.5) * sc;
  for (let i = 0; i < positions.length; i += 3) {
    const point = top.at(cowboyBrim.points[i] * width, cowboyBrim.points[i + 1] * sc, cowboyBrim.points[i + 2] * length);
    positions[i] = point.x;
    positions[i + 1] = point.y;
    positions[i + 2] = point.z;
  }
  addMesh(s, positions, cowboyBrim.indices, body);
  // Dark leather hatband wrapping cleanly around crown base
  oval(s, band, top, 0, 3.8*sc, -0.4*sc, 17.8*sc, 2.8*sc, 18.0*sc);
  // Tall tapered Western crown with smooth center crease
  const plane = brimPlane(top, 1.8 * sc);
  oval(s, body, top, 0, 8.8*sc, -0.5*sc, 16.5*sc, 13.8*sc, 17.0*sc, plane);
  for (const sign of [-1, 1]) {
    const ridge = top.offset(sign * 4.8 * sc, 15.2 * sc, -0.8 * sc, 0, -0.06, sign * 0.16);
    oval(s, body, ridge, 0, 0, 0, 9.2*sc, 7.6*sc, 13.0*sc);
  }
}

function headphones(s, head, [shell, cushion, star], width = 20.7, arch = width > 24 ? 14 : 22) {
  for (let i = 0; i <= 32; i++) {
    const t = Math.PI * i / 32;
    ball(s, head, (width + 2) * Math.cos(t), 1 + arch * Math.sin(t), -1, 2.5, shell);
  }
  for (const d of [-1, 1]) {
    const ear = head.offset(d * width, 0.4, 1.5, d * 1.19);
    oval(s, cushion, ear, 0, 0, 0, 10.2, 11.6, 5.3);
    oval(s, shell, ear, 0, 0, 3.9, 9.3, 10.1, 4.6);
    oval(s, star, ear, 0, 0, 8.15, 2.0, 2.0, 1.08);
    for (let i = 0; i < 5; i++) {
      const ray = ear.offset(0, 0, 8.15, 0, 0, i * TAU / 5);
      oval(s, star, ray, 0, 1.85, 0, 1.32, 2.15, 1.04);
      oval(s, star, ray, 0, 3.65, 0, 0.72, 1.55, 0.94);
    }
  }
}

const HAMSTER_HAT_FITS = {
  topHat:    {y: 5.4, z: -1.2, pitch: 14},
  straw:     {y: 2,   z: -3,   pitch: 4},
  cap:       {y: 3.8, z: -2,   pitch: 7},
  cowboyHat: {y: 4.4, z: 0,    pitch: 9}
};

const FROG_HEAD_FITS = {
  crown:     {y: 4,    z: -7,  pitch: 21},
  cowboyHat: {y: -2.6, z: 3.4, pitch: 11},
  straw:     {y: 2,    z: 0.4, pitch: 11},
  cap:       {y: 3.6,  z: 4.8, pitch: 4},
  topHat:    {y: -0.8, z: 0,   pitch: 10}
};

export function buildHead(s, rig, choice, colors, pet, fit) {
  if (Object.hasOwn(hats,choice)) return noveltyHat(s,rig,choice,colors,pet,fit);
  const mount = rig.hat;
  const head = mount ? frame(mount.origin, mount.axes) : frame(rig.joints.head, rig.axes.head);
  const cat = pet.species === '猫', frog = pet.species === '青蛙', hamster = pet.species === '仓鼠';
  if (choice === 'crown') {
    const baseCrown = pet.species === '青蛙'
      ? applyFit(frame(rig.joints.head, rig.axes.head), FROG_HEAD_FITS.crown)
      : frame(rig.joints.head, rig.axes.head);
    const center = frog ? [0, 18, 1] : hamster ? [0, 17, 0.5] : [0, 22, 0];
    return crown(s, applyCenteredFit(baseCrown, fit, center), colors, pet.species);
  }
  if (choice === 'headphones') {
    if (pet.species === '青蛙') {
      // Place earcups on the cheeks at the right height, then tilt the headband slightly backward (~21°) around the earcups.
      const basePhones = frame(rig.joints.head, rig.axes.head).offset(0, -1.5, 6.5, 0, 0.36).offset(0, 8, 0, 0, -0.36);
      return headphones(s, applyCenteredFit(basePhones, fit, [0, 5, 1]), colors, 24.0, 23.5);
    }
    const basePhones = pet.species === '仓鼠' ? head.offset(0, 0, 0, 0, -32 * DEG, 0) : head;
    return headphones(s, applyCenteredFit(basePhones, fit, [0, 5, 1]), colors, mount?.width);
  }
  let baseHat = mount ? head.offset(0, mount.brimRise, mount.brimForward, 0, mount.brimPitch) : head;
  if (pet.species === '仓鼠') {
    baseHat = applyFit(baseHat.offset(0, -12.4, -1, -7 * DEG, 0, -5 * DEG), HAMSTER_HAT_FITS[choice]);
  } else if (pet.species === '青蛙') {
    baseHat = applyFit(baseHat, FROG_HEAD_FITS[choice]);
  }
  if (choice === 'cap') cap(s, applyCenteredFit(baseHat, fit, [0, 16, -4]), colors);
  if (choice === 'straw') straw(s, applyCenteredFit(baseHat, fit, [0, 18, 0]), colors, mount?.strawRoll);
  if (choice === 'topHat' || choice === 'cowboyHat') {
    const base = cat ? frame(rig.joints.head, rig.axes.head) : baseHat;
    const center = choice === 'topHat'
      ? [0, cat ? 29 : frog ? 29 : hamster ? 24 : 27, 0]
      : [0, cat ? 27 : frog ? 25 : hamster ? 22 : 23, 0];
    const build = choice === 'topHat' ? topHat : cowboyHat;
    build(s, applyCenteredFit(base, fit, center), colors, pet.species, mount?.strawRoll);
  }
}

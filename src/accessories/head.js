import {frame, oval, flower} from './geometry.js';
import {addBall, addOval} from '../engine/render/surface.js';
import {TAU, dot3} from '../engine/math.js';

export function buildFlowers(s, rig, side, colors) {
  // Use the actual ear frames, including breed-specific placement and ear flicks.
  for (const i of [0, 1]) {
    if (side !== 'both' && side !== (i ? 'right' : 'left')) continue;
    const ear = frame(rig.earBases[i], rig.earFrames[i]);
    const sign = i ? -1 : 1;
    flower(s, ear.offset(sign * 1.4, 3, 7.3, -sign * 0.21, -0.18), colors, 8.3);
  }
}

// Terminate the crown at the brim, which closes the cut from underneath.
function brimPlane(top, height) {
  const normal = top.axes.up;
  return {...normal, min:dot3(normal, top.origin) + height};
}

function cap(s, head, [crown, panel, brim]) {
  // Backwards baseball cap with a short strap and a rear-facing visor.
  const top = head.offset(0, 14, 0, -0.52, -0.09, 0.08);
  const plane = brimPlane(top, -2.2);
  addOval(s, top.origin, top.axes, 20.8, 12.7, 18.7, crown, null, plane);
  addOval(s, top.at(0, 1.3, 6), top.axes, 16, 11.55, 13.6, panel, null, plane);
  oval(s, brim, top, 0, -2.2, 0, 21.7, 1.85, 20.1);
  oval(s, brim, top.offset(0, -3.2, -16, 0, -0.13), 0, 0, 0, 18.6, 1.95, 15.2);
  oval(s, brim, top, 0, 0.6, 19, 6.6, 3.9, 1.25);
  oval(s, crown, top, 0, -1.2, 20, 6, 1.15, 0.9);
  oval(s, brim, top, 0, 12.4, 0, 2.7, 1.6, 2.7);
}

function straw(s, head, [straw, ribbon, petals, center], roll = 0.17) {
  const top = head.offset(0, 12.8, 0, 0, -0.21, roll);
  oval(s, straw, top, 0, 0, 0, 27.1, 2.4, 25.2);
  addOval(s, top.at(0, 3.2, 0), top.axes, 19.9, 11, 18.8, straw, null, brimPlane(top, 0));
  oval(s, ribbon, top, 0, 4.2, 0, 20.85, 3.5, 19.75);
  flower(s, top.offset(12, 4.4, 17.2, 0.48, -0.26), [petals, center], 5.75);
}

function crown(s, head, [gold, lining], species) {
  const cat = species === '猫', frog = species === '青蛙';
  const size = cat ? 0.82 : 1;
  const base = head.offset(0, frog ? 14.7 : cat ? 18.6 : 18, frog ? 1 : 0, 0, frog ? -0.24 : -0.4, 0);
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
  const cat = species === '猫', frog = species === '青蛙';
  const sc = cat ? 0.72 : 1;
  const top = head.offset(0, frog ? 16.0 : cat ? 19.2 : 13.6, frog ? -1.4 : 0, 0, cat ? -0.32 : -0.20, cat ? 0.10 : roll);
  // Wide oval brim with slight upward curl at left/right edges
  oval(s, body, top, 0, 0, 0, (frog ? 29.5 : 31.5)*sc, 2.2*sc, (frog ? 25.0 : 28.8)*sc);
  for (const sign of [-1, 1]) {
    oval(s, body, top.offset(sign * (frog ? 20.0 : 21.5) * sc, 1.6 * sc, 0, 0, 0, sign * 0.20), 0, 0, 0, 11.2*sc, 2.0*sc, (frog ? 19.5 : 22)*sc);
  }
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

// Western cowboy hat with swooping upturned side brims, leather band, and pinched crown.
function cowboyHat(s, head, [body, band], species, roll = 0.08) {
  const cat = species === '猫', frog = species === '青蛙';
  const sc = cat ? 0.76 : frog ? 0.86 : 1;
  const top = head.offset(0, frog ? 17.4 : cat ? 19.0 : 13.4, frog ? -2.2 : 0, 0, cat ? -0.30 : frog ? -0.26 : -0.19, cat ? 0.06 : roll);
  // Central brim base
  oval(s, body, top, 0, 0.2*sc, 0, 26.5*sc, 2.2*sc, 27.0*sc);
  // Swooping upturned side brims + gentle front/back dip
  for (let i = 0; i < 16; i++) {
    const a = TAU * i / 16;
    const cx = Math.cos(a), sz = Math.sin(a);
    const sideLift = cx * cx;
    const bx = cx * 24.5 * sc;
    const bz = sz * (frog ? 19.5 : 23.0) * sc;
    const by = (sideLift * 6.8 - (frog ? 0 : (1 - sideLift) * 1.4)) * sc;
    const seg = top.offset(bx, by, bz, 0, sz * 0.14, -cx * 0.44);
    oval(s, body, seg, 0, 0, 0, 9.8*sc, 2.3*sc, 9.5*sc);
  }
  // Dark leather hatband around crown base
  oval(s, band, top, 0, 3.8*sc, 0, 18.8*sc, 2.9*sc, 18.2*sc);
  // Pinched Western crown: two raised side ridges with a center crease valley
  const plane = brimPlane(top, 1.5 * sc);
  addOval(s, top.at(0, 7.2*sc, -1.0*sc), top.axes, 17.6*sc, 9.2*sc, 17.2*sc, body, null, plane);
  for (const sign of [-1, 1]) {
    const ridge = top.offset(sign * 6.6 * sc, 13.8 * sc, -1.2 * sc, 0, -0.08, sign * -0.18);
    oval(s, body, ridge, 0, 0, 0, 8.2*sc, 7.0*sc, 13.5*sc);
  }
  // Subtle front pinch nose
  oval(s, body, top, 0, 12.2*sc, 8.8*sc, 7.5*sc, 6.2*sc, 6.5*sc);
}

function headphones(s, head, [shell, cushion, star], width = 20.7, arch = width > 24 ? 14 : 22) {
  for (let i = 0; i <= 32; i++) {
    const t = Math.PI * i / 32;
    addBall(s, head.at((width + 2) * Math.cos(t), 1 + arch * Math.sin(t), -1), 2.5, shell);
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

export function buildHead(s, rig, choice, colors, pet) {
  const mount = rig.hat;
  const head = mount ? frame(mount.origin, mount.axes) : frame(rig.joints.head, rig.axes.head);
  if (choice === 'crown') return crown(s, frame(rig.joints.head, rig.axes.head), colors, pet.species);
  if (choice === 'headphones') {
    if (pet.species === '青蛙') {
      // Place earcups on the cheeks at the right height, then tilt the headband slightly backward (~21°) around the earcups.
      return headphones(s, frame(rig.joints.head, rig.axes.head).offset(0, -1.5, 6.5, 0, 0.36).offset(0, 8, 0, 0, -0.36), colors, 24.0, 23.5);
    }
    return headphones(s, head, colors, mount?.width);
  }
  const hat = mount ? head.offset(0, mount.brimRise, mount.brimForward, 0, mount.brimPitch) : head;
  if (choice === 'cap') cap(s, hat, colors);
  if (choice === 'straw') straw(s, hat, colors, mount?.strawRoll);
  if (choice === 'topHat') topHat(s, pet.species === '猫' ? frame(rig.joints.head, rig.axes.head) : hat, colors, pet.species, mount?.strawRoll);
  if (choice === 'cowboyHat') cowboyHat(s, pet.species === '猫' ? frame(rig.joints.head, rig.axes.head) : hat, colors, pet.species, mount?.strawRoll);
}

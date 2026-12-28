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

function crown(s, head, [gold, trim, gem], species) {
  // The little coronet sits between the ears or just behind the eye ridges.
  const cat = species === '猫', frog = species === '青蛙';
  const size = cat ? 0.82 : 1;
  const base = head.offset(0, frog ? 10.7 : cat ? 18.6 : 18, frog ? 6 : 0, -0.08, -0.38, 0.1);
  const piece = (id, x, y, z, w, h, d) =>
    oval(s, id, base, x*size, y*size, z*size, w*size, h*size, d*size);
  piece(trim, 0, 0.4, 0, 10.6, 1.85, 8.9);
  piece(gold, 0, 3.1, 0, 10.9, 3.6, 9.3);
  piece(gold, 0, 4.9, 0, 10.3, 2.85, 8.8);
  for (let i = 0; i < 5; i++) {
    const angle = i * TAU / 5;
    const dx = Math.sin(angle), dz = Math.cos(angle);
    const height = i === 0 ? 13 : dz < 0 ? 5.2 : 9;
    for (let j = 0; j < 5; j++) {
      const t = j / 4;
      const r = 4.45 - 3.35 * t;
      piece(gold, dx * (7.1 + 4.3*t), 3 + height*t, dz * (5.9 + 2.7*t), r, 3.4 - t, r);
    }
    addBall(s, base.at(11.4*dx*size, (5.8 + height)*size, 8.6*dz*size), 2.45*size, gold);
  }
  piece(trim, 0, 4.6, 9.4, 3.7, 4.05, 1.6);
  piece(gem, 0, 4.6, 10.2, 2.75, 3.15, 1.55);
  piece(gold, -0.82, 5.9, 11.55, 0.55, 0.65, 0.35);
}

function headphones(s, head, [shell, cushion, star], width = 20.7) {
  for (let i = 0; i <= 32; i++) {
    const t = Math.PI * i / 32;
    addBall(s, head.at((width + 2) * Math.cos(t), 1 + (width > 24 ? 14 : 22) * Math.sin(t), -1), 2.5, shell);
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
  if (choice === 'crown') return crown(s, head, colors, pet.species);
  if (choice === 'headphones') return headphones(s, head, colors, mount?.width);
  const hat = mount ? head.offset(0, mount.brimRise, mount.brimForward, 0, mount.brimPitch) : head;
  if (choice === 'cap') cap(s, hat, colors);
  if (choice === 'straw') straw(s, hat, colors, mount?.strawRoll);
}

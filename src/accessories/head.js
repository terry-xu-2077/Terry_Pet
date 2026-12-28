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
  // A smooth base and five identical tapered panels with rounded tips.
  oval(s, lining, base, 0, 3.5*size, 0, 8.4*size, 2.8*size, 8.4*size);
  for (let i = 0; i < 5; i++) {
    const panel = base.offset(0, 0, 0, TAU * i / 5);
    const wall = panel.offset(0, 3.2*size, 8*size, 0, 0.31);
    for (const inside of [true, false]) {
      const id = inside ? lining : gold;
      const face = wall.offset(0, (inside ? 0.42 : 0)*size, (inside ? -0.94 : 0)*size);
      oval(s, id, face, 0, 1*size, 0, 6.6*size, 4.5*size, 2.35*size);
      oval(s, id, face, 0, 5.2*size, 0, 3.2*size, 6.4*size, 1.9*size);
      for (const sign of [-1, 1]) {
        const edge = face.offset(sign*2.3*size, 5*size, 0, 0, 0, sign*0.415);
        oval(s, id, edge, 0, 0, 0, 1.4*size, 6.6*size, 1.4*size);
      }
    }
  }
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
      // Counter the frog head's upward rest pitch (-0.36), shift onto the cheeks, and lift vertically over the brows.
      return headphones(s, frame(rig.joints.head, rig.axes.head).offset(0, -1.5, 6.5, 0, 0.36).offset(0, 8, 0), colors, 24.0, 23.5);
    }
    return headphones(s, head, colors, mount?.width);
  }
  const hat = mount ? head.offset(0, mount.brimRise, mount.brimForward, 0, mount.brimPitch) : head;
  if (choice === 'cap') cap(s, hat, colors);
  if (choice === 'straw') straw(s, hat, colors, mount?.strawRoll);
}

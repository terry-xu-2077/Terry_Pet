import {frame, oval, flower} from './geometry.js';
import {addBall} from '../engine/render/surface.js';
import {TAU} from '../engine/math.js';

export function buildFlowers(s, rig, side, colors) {
  // Use the actual ear frames, including breed-specific placement and ear flicks.
  for (const i of [0, 1]) {
    if (side !== 'both' && side !== (i ? 'right' : 'left')) continue;
    const ear = frame(rig.earBases[i], rig.earFrames[i]);
    const sign = i ? -1 : 1;
    flower(s, ear.offset(sign * 1.4, 3, 7.3, -sign * 0.21, -0.18), colors, 8.3);
  }
}

function cap(s, head, [crown, panel, brim]) {
  // Backwards baseball cap with a short strap and a rear-facing visor.
  const top = head.offset(0, 14, 0, -0.52, -0.09, 0.08);
  oval(s, crown, top, 0, 0, 0, 20.8, 12.7, 18.7);
  oval(s, panel, top, 0, 1.3, 6, 16, 11.55, 13.6);
  oval(s, brim, top, 0, -2.2, 0, 21.7, 3.15, 20.1);
  oval(s, brim, top.offset(0, -3.2, -16, 0, -0.13), 0, 0, 0, 18.6, 1.95, 15.2);
  oval(s, brim, top, 0, 0.6, 19, 6.6, 3.9, 1.25);
  oval(s, crown, top, 0, -1.2, 20, 6, 1.15, 0.9);
  oval(s, brim, top, 0, 12.4, 0, 2.7, 1.6, 2.7);
}

function straw(s, head, [straw, ribbon, petals, center]) {
  const top = head.offset(0, 12.8, 0, 0, -0.21, 0.17);
  oval(s, straw, top, 0, 0, 0, 27.1, 2.4, 25.2);
  oval(s, straw, top, 0, 3.2, 0, 19.9, 11, 18.8);
  oval(s, ribbon, top, 0, 4.2, 0, 20.85, 3.5, 19.75);
  flower(s, top.offset(12, 4.4, 17.2, 0.48, -0.26), [petals, center], 5.75);
}

function headphones(s, head, [shell, cushion, star]) {
  for (let i = 0; i <= 32; i++) {
    const t = Math.PI * i / 32;
    addBall(s, head.at(22.7 * Math.cos(t), 1 + 22 * Math.sin(t), -1), 2.5, shell);
  }
  for (const d of [-1, 1]) {
    const ear = head.offset(d * 20.7, 0.4, 1.5, d * 1.19);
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

export function buildHead(s, rig, choice, colors) {
  const head = frame(rig.joints.head, rig.axes.head);
  if (choice === 'cap') cap(s, head, colors);
  if (choice === 'straw') straw(s, head, colors);
  if (choice === 'headphones') headphones(s, head, colors);
}

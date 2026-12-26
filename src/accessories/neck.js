import {frame, oval} from './geometry.js';
import {addBall} from '../engine/render/surface.js';
import {TAU, clamp, invAxes, sub3} from '../engine/math.js';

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
  addBall(s, neck.at(0, 0.5, 1), 2.4, gold);
  addBall(s, neck.at(0, -4.2, 1.4), 5, gold);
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
  addBall(s, neck.at(0, -1, 3), 2.05, center);
}

export function buildNeck(s, rig, choice, colors) {
  const head = frame(rig.joints.head, rig.axes.head);
  // The breast can extend past the chin when the duck tucks its head.
  // Fit the band to the torso in head-local space so the pendant stays outside.
  const duck = Boolean(rig.joints.body);
  const chest = rig.joints.body ?? rig.joints.chest;
  const delta = invAxes(head.axes, sub3(chest, head.origin));
  const radius = duck ? 17.2 : 19.2;
  const front = duck ? clamp(delta.z + 23.5, 9, 20) : 14;
  const collar = head.offset(delta.x * 0.26, duck ? -18.8 : -17.8, front - radius);
  const strap = choice === 'clover' ? colors[2] : colors[0];
  oval(s, strap, collar, 0, 0, 0, radius, 2.85, radius);
  const charm = collar.offset(0, -0.5, radius + 1.2, 0, -0.23);
  if (choice === 'bow') bow(s, charm, colors);
  if (choice === 'bell') bell(s, charm, colors);
  if (choice === 'clover') clover(s, charm, colors);
}

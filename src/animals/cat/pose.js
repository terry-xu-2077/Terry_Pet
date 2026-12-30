import { createPose } from '../../engine/pose.js';
import { DEG } from '../../engine/math.js';

export const Pose = createPose({
  root:   {x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, pivotY: 0, squash: 1},
  pelvis: {x: 0, y: 23.0, z: -13.8, roll: 0},
  chest:  {x: 0, y: 24.5, z: 12.2,  roll: 0},
  head:   {x: 0, y: 45.5, z: 20.2,  yaw: 0, pitch: 0, roll: 0},
  earL:   {pitch: 0, splay: 0},
  earR:   {pitch: 0, splay: 0},
  legFL:  {x: 8.8,  y: 0, z: 15.5, curl: 0},
  legFR:  {x: -8.8, y: 0, z: 15.5, curl: 0},
  legBL:  {x: 9.2,  y: 0, z: -15.5, curl: 0},
  legBR:  {x: -9.2, y: 0, z: -15.5, curl: 0},
  tail:   {lift: 52 * DEG, side: 0, curlUp: 56 * DEG, curlSide: 0, tipUp: 0, sHook: 0, riseAt: 0.10, wave: 0, phase: 0, ground: 1, steady: 0, rearward: 0, wagSin: 0, wagCos: 0},
  eyes:   {open: 1, lookX: 0, lookY: 0, happy: 0, dizzy: 0, phase: 0},
  mouth:  {open: 0, tongue: 0, blush: 0},
  shadow: {alpha: 1, scale: 1},
  fx:     {lap: 0, kick: 0, stride: 0, flourish: 0, zzz: 0, hearts: 0, stars: 0, impactL: 0, impactR: 0, meow: 0, spinner: 0, phase: 0}
}, ['root.yaw', 'root.pitch', 'root.roll', 'head.yaw', 'tail.phase'], 'tail');

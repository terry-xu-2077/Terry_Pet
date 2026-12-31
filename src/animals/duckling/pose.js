import {createPose} from '../../engine/pose.js';

export const duckPose = createPose({
  root: {x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, pivotY: 0},
  body: {x: 0, y: 23, z: -2, roll: 0, pitch: 0, yaw: 0},
  head: {x: 0, y: 24, z: 8, pitch: 0, yaw: 0, roll: 0},
  face: {open: 0, blink: 0},
  tail: {yaw: 0, pitch: 0},
  leftWing: {x: 14, y: 4, z: 1, roll: -1.1, yaw: 0},
  rightWing: {x: -14, y: 4, z: 1, roll: 1.1, yaw: 0},
  leftTip: {x: 0}, rightTip: {x: 0},
  leftFoot: {x: 7, y: 0, z: 0, pitch: 0},
  rightFoot: {x: -7, y: 0, z: 0, pitch: 0},
  feet: {tucked: 0},
  water: {amount: 0, wave: 0},
  fx: {quack: 0, zzz: 0, phase: 0}
}, ['root.yaw', 'root.pitch', 'head.yaw']);

export const sides = [['left', 1], ['right', -1]];
export function wings(p, angle, extension = 0, sweep = 0) {
  p.leftWing.roll = angle;
  p.rightWing.roll = -angle;
  p.leftWing.yaw = sweep;
  p.rightWing.yaw = -sweep;
  p.leftTip.x = extension;
  p.rightTip.x = -extension;
}

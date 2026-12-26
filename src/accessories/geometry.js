import {add3, xfAxesXYZ, turnAxes, TAU} from '../engine/math.js';
import {addBall, addOval} from '../engine/render/surface.js';

export function frame(origin, axes) {
  const at = (x, y, z) => add3(origin, xfAxesXYZ(axes, x, y, z));
  return {
    origin, axes, at,
    offset(x, y, z, yaw = 0, pitch = 0, roll = 0) {
      return frame(at(x, y, z), turnAxes(axes, yaw, pitch, roll));
    }
  };
}

export function oval(surface, part, base, x, y, z, rx, ry, rz) {
  addOval(surface, base.at(x, y, z), base.axes, rx, ry, rz, part);
}

export function flower(s, base, [petal, center], radius) {
  for (let i = 0; i < 5; i++) {
    const axis = base.offset(0, 0, 0, 0, 0, i * TAU / 5 + 0.16);
    oval(s, petal, axis, 0, radius * 0.56, 0, radius * 0.33, radius * 0.48, radius * 0.25);
  }
  addBall(s, base.at(0, 0, radius * 0.23), radius * 0.32, center);
}

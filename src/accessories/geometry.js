import {add3, xfAxesXYZ, turnAxes, TAU, DEG} from '../engine/math.js';
import {addBall, addOval} from '../engine/render/surface.js';

export function frame(origin, axes, scale = 1) {
  const at = (x, y, z) => add3(origin, xfAxesXYZ(axes, x * scale, y * scale, z * scale));
  return {
    origin, axes, scale, at,
    offset(x, y, z, yaw = 0, pitch = 0, roll = 0) {
      return frame(at(x, y, z), turnAxes(axes, yaw, pitch, roll), scale);
    }
  };
}

export function applyFit(base, fit) {
  if (!fit) return base;
  const x = fit.x || 0, y = fit.y || 0, z = fit.z || 0;
  const yaw = (fit.yaw || 0) * DEG, pitch = (fit.pitch || 0) * DEG, roll = (fit.roll || 0) * DEG;
  const scale = (base.scale ?? 1) * (fit.scale ?? 1);
  if (!x && !y && !z && !yaw && !pitch && !roll && scale === (base.scale ?? 1)) return base;
  return frame(base.at(x, y, z), turnAxes(base.axes, yaw, pitch, roll), scale);
}

export function oval(surface, part, base, x, y, z, rx, ry, rz) {
  const sc = base.scale ?? 1;
  addOval(surface, base.at(x, y, z), base.axes, rx * sc, ry * sc, rz * sc, part);
}

export function ball(surface, base, x, y, z, r, part) {
  const sc = base.scale ?? 1;
  addBall(surface, base.at(x, y, z), r * sc, part);
}

export function flower(s, base, [petal, center], radius) {
  for (let i = 0; i < 5; i++) {
    const axis = base.offset(0, 0, 0, 0, 0, i * TAU / 5 + 0.16);
    oval(s, petal, axis, 0, radius * 0.56, 0, radius * 0.33, radius * 0.48, radius * 0.25);
  }
  ball(s, base, 0, 0, radius * 0.23, radius * 0.32, center);
}

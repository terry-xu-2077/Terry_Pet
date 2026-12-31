import {add3, sub3, mul3, dot3, cross3, len3, xfAxesXYZ, turnAxes, TAU, DEG} from '../engine/math.js';
import {addBall, addOval, addTransformedOval} from '../engine/render/surface.js';

function scaleAxes(axes, sx, sy, sz) {
  return {
    side: mul3(axes.side, sx),
    up: mul3(axes.up, sy),
    nose: mul3(axes.nose, sz)
  };
}

function makeFrame(origin, axes, scale, basis, uniform) {
  const at = uniform
    ? (x, y, z) => add3(origin, xfAxesXYZ(axes, x * scale, y * scale, z * scale))
    : (x, y, z) => add3(origin, xfAxesXYZ(basis, x, y, z));
  return {
    origin, axes, scale, basis, uniform, at,
    offset(x, y, z, yaw = 0, pitch = 0, roll = 0) {
      const nextAxes = turnAxes(axes, yaw, pitch, roll);
      const nextBasis = uniform ? scaleAxes(nextAxes, scale, scale, scale) : turnAxes(basis, yaw, pitch, roll);
      return makeFrame(at(x, y, z), nextAxes, scale, nextBasis, uniform);
    }
  };
}

export function frame(origin, axes, scale = 1) {
  return makeFrame(origin, axes, scale, scaleAxes(axes, scale, scale, scale), true);
}

export function applyFit(base, fit) {
  if (!fit) return base;
  const x = fit.x || 0, y = fit.y || 0, z = fit.z || 0;
  const yaw = (fit.yaw || 0) * DEG, pitch = (fit.pitch || 0) * DEG, roll = (fit.roll || 0) * DEG;
  const s = fit.scale ?? 1;
  const sx = s * (fit.scaleX ?? 1), sy = s * (fit.scaleY ?? 1), sz = s * (fit.scaleZ ?? 1);
  if (!x && !y && !z && !yaw && !pitch && !roll && sx === 1 && sy === 1 && sz === 1) return base;
  const uniform = base.uniform !== false && sx === sy && sy === sz;
  const nextAxes = turnAxes(base.axes, yaw, pitch, roll);
  const nextScale = (base.scale ?? 1) * (sx === sy && sy === sz ? sx : Math.cbrt(sx * sy * sz));
  const nextBasis = uniform
    ? scaleAxes(nextAxes, nextScale, nextScale, nextScale)
    : scaleAxes(turnAxes(base.basis, yaw, pitch, roll), sx, sy, sz);
  return makeFrame(base.at(x, y, z), nextAxes, nextScale, nextBasis, uniform);
}

// Keep the position established by the old mount-based fit. New rotations
// and scale changes act about the accessory center in that fitted position.
export function applyCenteredFit(base, fit, [x, y, z]) {
  if (!fit) return base;
  const next = applyFit(base, fit);
  const sameScale = ['scale', 'scaleX', 'scaleY', 'scaleZ'].every(
    key => (fit[key] ?? 1) === (fit.legacy?.[key] ?? 1)
  );
  const sameAngles = ['yaw', 'pitch', 'roll'].every(
    key => (fit[key] ?? 0) === (fit.legacy?.[key] ?? 0)
  );
  if (sameScale && sameAngles) return next;
  const legacy = applyFit(base, fit.legacy);
  const oldRadius = sub3(legacy.at(x, y, z), legacy.origin);
  const newRadius = sub3(next.at(x, y, z), next.origin);
  return makeFrame(add3(next.origin, sub3(oldRadius, newRadius)), next.axes, next.scale, next.basis, next.uniform);
}

export function planeY(base, height) {
  if (base.uniform !== false) {
    const normal = base.axes.up;
    return {...normal, min: dot3(normal, base.origin) + height * (base.scale ?? 1)};
  }
  const {side, up, nose} = base.basis;
  const c2 = cross3(nose, side);
  const det = dot3(up, c2);
  const v = mul3(c2, 1 / det);
  const invLen = 1 / len3(v);
  const normal = mul3(v, invLen);
  return {...normal, min: dot3(normal, base.origin) + height * invLen};
}

export function oval(surface, part, base, x, y, z, rx, ry, rz, clip = null) {
  if (base.uniform !== false) {
    const sc = base.scale ?? 1;
    addOval(surface, base.at(x, y, z), base.axes, rx * sc, ry * sc, rz * sc, part, null, clip);
  } else {
    addTransformedOval(surface, base.at(x, y, z), base.basis, rx, ry, rz, part, null, clip);
  }
}

export function ball(surface, base, x, y, z, r, part) {
  if (base.uniform !== false) {
    const sc = base.scale ?? 1;
    addBall(surface, base.at(x, y, z), r * sc, part);
  } else {
    addTransformedOval(surface, base.at(x, y, z), base.basis, r, r, r, part);
  }
}

export function flower(s, base, [petal, center], radius) {
  for (let i = 0; i < 5; i++) {
    const axis = base.offset(0, 0, 0, 0, 0, i * TAU / 5 + 0.16);
    oval(s, petal, axis, 0, radius * 0.56, 0, radius * 0.33, radius * 0.48, radius * 0.25);
  }
  ball(s, base, 0, 0, radius * 0.23, radius * 0.32, center);
}

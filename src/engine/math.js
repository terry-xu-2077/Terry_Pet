const {sin, cos, abs, PI, hypot, atan2, floor} = Math;

export const TAU = PI * 2;
export const DEG = PI / 180;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const mix = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
export const ramp = (x, a, b) => smoothstep(0, 1, (x - a) / (b - a));
export const frac = x => x - floor(x);
export const wrapAngle = a => atan2(sin(a), cos(a));
export const follow = (rate, dt) => 1 - Math.exp(-rate * dt);
export const sinC = t => sin(t * TAU);
export const cosC = t => cos(t * TAU);
export const bump = (t, center, halfW) => { const d = abs(t - center) / halfW; return d >= 1 ? 0 : (1 + cos(d * PI)) * 0.5; };
export const win = (t, a, b, edge) => smoothstep(a, a + edge, t) * (1 - smoothstep(b - edge, b, t));
export const hold4 = (t, a, b, c, d) => ramp(t, a, b) * ramp(t, d, c);

export const V3 = (x = 0, y = 0, z = 0) => ({x, y, z});
export const add3 = (a, b, s = 1) => V3(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s);
export const sub3 = (a, b) => V3(a.x - b.x, a.y - b.y, a.z - b.z);
export const mul3 = (a, s) => V3(a.x * s, a.y * s, a.z * s);
export const dot3 = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const lenSq3 = a => a.x * a.x + a.y * a.y + a.z * a.z;
export const len3 = a => hypot(a.x, a.y, a.z);
export const nrm3 = (a, fb = V3(0, 0, 1)) => { const l = len3(a); return l > 1e-6 ? V3(a.x / l, a.y / l, a.z / l) : fb; };
export const lerp3 = (a, b, t) => V3(mix(a.x, b.x, t), mix(a.y, b.y, t), mix(a.z, b.z, t));
export function sampleSpline(points, t) {
  const last = points.length - 1;
  const f = clamp(t) * last;
  const i = Math.min(last - 1, Math.floor(f));
  const u = f - i, u2 = u*u, u3 = u2*u;
  const a = points[Math.max(0, i - 1)], b = points[i];
  const c = points[i + 1], d = points[Math.min(last, i + 2)];
  const component = key => 0.5 * (
    2*b[key] + (-a[key]+c[key])*u + (2*a[key]-5*b[key]+4*c[key]-d[key])*u2 +
    (-a[key]+3*b[key]-3*c[key]+d[key])*u3
  );
  return V3(component('x'), component('y'), component('z'));
}
export const cross3 = (a, b) => V3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const reject3 = (a, n) => add3(a, n, -dot3(a, n));
export const bez3 = (a, b, c, t) => {
  const u = 1 - t, uu = u * u, uv = 2 * u * t, tt = t * t;
  return V3(a.x * uu + b.x * uv + c.x * tt, a.y * uu + b.y * uv + c.y * tt, a.z * uu + b.z * uv + c.z * tt);
};

// Orthographic camera: model space X=left, Y=up, Z=nose(forward).
// After camera transform: X=screen right, Y=screen down, Z=depth toward viewer.
export const CAM_ELEV = 22 * DEG;
export const SE = sin(CAM_ELEV); // 0.3746066 (Below)
export const CE = cos(CAM_ELEV); // 0.9271839 (Across)

export const CAM_AXES = {
  side: V3(1, 0, 0),
  up:   V3(0, -CE, SE),
  nose: V3(0, SE, CE)
};

export function makeAxes(side, up, nose) { return {side, up, nose}; }
export function xfAxes(ax, p) {
  return V3(
    ax.side.x * p.x + ax.up.x * p.y + ax.nose.x * p.z,
    ax.side.y * p.x + ax.up.y * p.y + ax.nose.y * p.z,
    ax.side.z * p.x + ax.up.z * p.y + ax.nose.z * p.z
  );
}
export function xfAxesXYZ(ax, x, y, z) {
  return V3(
    ax.side.x * x + ax.up.x * y + ax.nose.x * z,
    ax.side.y * x + ax.up.y * y + ax.nose.y * z,
    ax.side.z * x + ax.up.z * y + ax.nose.z * z
  );
}
export function invAxes(ax, p) {
  return V3(dot3(p, ax.side), dot3(p, ax.up), dot3(p, ax.nose));
}
export function turnAxes(ax, yaw, nod, tilt) {
  const sy = sin(yaw), cy = cos(yaw);
  const sn = sin(nod), cn = cos(nod);
  const st = sin(tilt), ct = cos(tilt);
  const dir = add3(mul3(ax.side, sy), ax.nose, cy);
  const across = add3(mul3(ax.side, cy), ax.nose, -sy);
  const normal = add3(mul3(ax.up, cn), dir, sn);
  return makeAxes(
    add3(mul3(across, ct), normal, st),
    add3(mul3(normal, ct), across, -st),
    add3(mul3(dir, cn), ax.up, -sn)
  );
}

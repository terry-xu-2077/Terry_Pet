import {addOval} from './surface.js';
import {clamp, dot3, smoothstep} from '../math.js';
import {blend32, packRGBA} from './color.js';

export const COL_EYE       = packRGBA(0x16, 0x12, 0x11);
export const COL_EYE_RIM   = packRGBA(0x0F, 0x0C, 0x0B);
export const COL_EYE_MID   = packRGBA(0x28, 0x22, 0x20);
export const COL_EYE_MATTE = packRGBA(0x4E, 0x44, 0x40);

// Eye-local coordinates in radii, with a broad light above and to the left.
export function matteEye(u, v, r2 = u*u + v*v, r = Math.sqrt(r2), brightness = 1) {
  const z = Math.sqrt(Math.max(0, 1 - Math.min(1, r2)));
  const ndotl = clamp(-0.38*u + 0.52*v + 0.76*z);
  const rim = smoothstep(0.72, 0.98, r);
  let color = blend32(COL_EYE, COL_EYE_MID, smoothstep(0.18, 0.92, ndotl) * (1 - rim * 0.7));
  const nd2 = ndotl * ndotl;
  const sheen = nd2 * nd2 * smoothstep(0.95, 0.48, r);
  if (sheen > 0.01) color = blend32(color, COL_EYE_MATTE, sheen * 0.86 * brightness);
  if (rim > 0.02) color = blend32(color, COL_EYE_RIM, rim * 0.65);
  return color;
}

// Separate from ink used for the nose, mouth, and closed eyelids.
export const PUPIL = 67;

// Project each point onto the actual pupil, including gaze, tilt and blink.
// Brightness only scales the wide sheen. 1 is the original cat finish.
export function registerPupil(rig, sign, center, axes, rx, ry, brightness = 1) {
  if (rig.pose?.fx?.soot) (rig.sootEyes ??= {})[sign]=center;
  const out = rig.pupilPlanes ??= new Float32Array(16);
  const start = sign > 0 ? 0 : 8;
  function plane(i,axis,radius) {
    out[i] = axis.x / radius;
    out[i+1] = axis.y / radius;
    out[i+2] = axis.z / radius;
    out[i+3] = -dot3(axis,center) / radius;
  }
  plane(start,axes.side,rx);
  plane(start+4,axes.up,ry);
  rig.eyeSheen = clamp(brightness, 0, 1.15);
}

export function addPupil(surface,rig,sign,center,axes,rx,ry,rz,part=PUPIL,brightness=1) {
  registerPupil(rig,sign,center,axes,rx,ry,brightness);
  addOval(surface,center,axes,rx,ry,rz,part);
}

export function projectedEye(rig,x,y,z) {
  const planes = rig.pupilPlanes;
  if (!planes) return COL_EYE;
  const head = rig.joints.head, side = rig.axes.head.side;
  const i = (x-head.x)*side.x + (y-head.y)*side.y + (z-head.z)*side.z >= 0 ? 0 : 8;
  const u = planes[i]*x + planes[i+1]*y + planes[i+2]*z + planes[i+3];
  const v = planes[i+4]*x + planes[i+5]*y + planes[i+6]*z + planes[i+7];
  const r2 = u*u + v*v;
  return matteEye(u,v,r2,Math.sqrt(r2),rig.eyeSheen);
}

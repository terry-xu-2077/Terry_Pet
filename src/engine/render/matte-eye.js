import {clamp, smoothstep} from '../math.js';
import {blend32, packRGBA} from './color.js';

export const COL_EYE       = packRGBA(0x16, 0x12, 0x11);
export const COL_EYE_RIM   = packRGBA(0x0F, 0x0C, 0x0B);
export const COL_EYE_MID   = packRGBA(0x28, 0x22, 0x20);
export const COL_EYE_MATTE = packRGBA(0x4E, 0x44, 0x40);

// Eye-local coordinates in radii, with a broad light above and to the left.
export function matteEye(u, v, r2 = u*u + v*v, r = Math.sqrt(r2)) {
  const z = Math.sqrt(Math.max(0, 1 - Math.min(1, r2)));
  const ndotl = clamp(-0.38*u + 0.52*v + 0.76*z);
  const rim = smoothstep(0.72, 0.98, r);
  let color = blend32(COL_EYE, COL_EYE_MID, smoothstep(0.18, 0.92, ndotl) * (1 - rim * 0.7));
  const nd2 = ndotl * ndotl;
  const sheen = nd2 * nd2 * smoothstep(0.95, 0.48, r);
  if (sheen > 0.01) color = blend32(color, COL_EYE_MATTE, sheen * 0.86);
  if (rim > 0.02) color = blend32(color, COL_EYE_RIM, rim * 0.65);
  return color;
}

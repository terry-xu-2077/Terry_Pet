import { clamp } from '../math.js';
const {min} = Math;

export const packRGBA = (r, g, b, a = 255) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
export const COL_INK       = packRGBA(0x2E, 0x23, 0x1D);
export function blend32(c0, c1, t) {
  if (t <= 0) return c0;
  if (t >= 1) return c1;
  const w = (t * 256 + 0.5) | 0, iw = 256 - w;
  const r = (((c0 & 255) * iw + (c1 & 255) * w + 128) >> 8);
  const g = ((((c0 >> 8) & 255) * iw + ((c1 >> 8) & 255) * w + 128) >> 8);
  const b = ((((c0 >> 16) & 255) * iw + ((c1 >> 16) & 255) * w + 128) >> 8);
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

// Warm 3D plush velvet lighting: warm subsurface shadow shift + soft ivory top-light & velvety rim sheen
export function velvet32(col, shade, rim) {
  let r = col & 255, g = (col >> 8) & 255, b = (col >> 16) & 255;
  if (shade < 0) {
    const s = clamp(-shade, 0, 0.92);
    // Warm subsurface shadow: preserves rich warmth on both cream fur and dark chocolate points!
    r = (r * (1 - 0.23 * s) + 0.5) | 0;
    g = (g * (1 - 0.28 * s) + 0.5) | 0;
    b = (b * (1 - 0.32 * s) + 0.5) | 0;
  } else if (shade > 0) {
    const h = clamp(shade * 0.46, 0, 0.26);
    r = (r + (255 - r) * h + 0.5) | 0;
    g = (g + (252 - g) * h + 0.5) | 0;
    b = (b + (243 - b) * h + 0.5) | 0;
  }
  if (rim > 0.01) {
    const rm = clamp(rim, 0, 0.22);
    r = min(255, (r + (255 - r * 0.55) * rm + 0.5) | 0);
    g = min(255, (g + (248 - g * 0.55) * rm + 0.5) | 0);
    b = min(255, (b + (238 - b * 0.55) * rm + 0.5) | 0);
  }
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

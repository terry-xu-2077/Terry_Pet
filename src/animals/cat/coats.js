import {packRGBA as rgb, blend32} from '../../engine/render/color.js';
import {smoothstep, TAU} from '../../engine/math.js';

const white = rgb(255, 249, 238), pink = rgb(234, 163, 150);
const blue = rgb(105, 114, 128), slate = rgb(72, 80, 94);
const seal = rgb(118, 88, 78), mink = rgb(173, 142, 124);
const fade = d => smoothstep(-0.7, 0.7, d);

// Coordinates are local to the moving head, spine or limb. The pattern follows
// the rig through turns, rolls and stretches without screen-space projection.
export const british = {
  bodyWidth: 1.09, cheeks: 1.09, earHeight: 0.82, tailWidth: 1.22,
  ear: slate, inner: rgb(196, 147, 150),
  head: (x, y, z) => blend32(blue, rgb(150, 157, 167), smoothstep(1, 0, Math.hypot(x / 12, (y + 5) / 8)) * fade(z - 8)),
  body: (u, h) => blend32(blue, slate, smoothstep(2, 16, h) * 0.3),
  leg: h => blend32(slate, blue, smoothstep(0, 10, h)),
  tail: u => blend32(blue, slate, u)
};

export const ragdoll = {
  bodyWidth: 1.08, cheeks: 1.045, tailWidth: 1.75,
  ear: seal, inner: pink,
  head(x, y, z) {
    const cap = blend32(mink, seal, smoothstep(-2, 10, z));
    const blaze = fade(7.2 - y * 0.79 - Math.abs(x)) * smoothstep(1, 11, z);
    return blend32(cap, white, Math.max(blaze, smoothstep(-7, -14, y)));
  },
  body: (u, h) => blend32(white, mink, smoothstep(-3, 13, h) * smoothstep(1.12, 0.72, u)),
  leg: () => white,
  tail: u => blend32(mink, seal, smoothstep(0, 0.6, u))
};

export function tabby(base, stripe, bib) {
  return {
    ear: stripe, inner: pink, tailWidth: 1.15,
    head(x, y, z) {
      const a = Math.abs(x);
      const forehead = Math.min(a - 1.65, Math.abs(a - 4.4 - y * 0.23) - 1.4);
      const brow = fade(-forehead) * smoothstep(4 + a * 0.26, 7 + a * 0.26, y);
      const whisker = Math.min(Math.abs(y + 3.8 - a * 0.18), Math.abs(y + 8 - a * 0.23));
      const cheek = fade(1.35 - whisker) * smoothstep(14, 19, a) * smoothstep(-6, 6, z);
      const patch = blend32(base, stripe, Math.max(brow, cheek));
      const muzzle = fade((bib ? 9 : 7) - Math.hypot(x, (y + 7) * 0.86)) * smoothstep(4, 11, z);
      return blend32(patch, white, Math.max(muzzle, smoothstep(-8, -14, y)));
    },
    body(u, h) {
      const bands = Math.cos((u * 3.4 + 0.17 * Math.sin(h * 0.19)) * TAU);
      const back = blend32(base, stripe, smoothstep(0.26, 0.72, bands) * smoothstep(-8, 7, h));
      return blend32(back, white, smoothstep(-3, -9, h) * (bib ? 1 : 0.62));
    },
    leg(h) {
      const band = fade(1.0 - Math.abs(h - 11));
      return blend32(white, blend32(base, stripe, band), smoothstep(4, 9, h));
    },
    tail: u => blend32(base, stripe, Math.max(smoothstep(0.1, 0.75, Math.cos(TAU * u * 4)), fade((u - 0.91) * 25)))
  };
}

export const silver = tabby(rgb(195, 197, 196), rgb(87, 91, 99), false);
export const ginger = tabby(rgb(245, 172, 86), rgb(189, 96, 39), true);

const ink = rgb(42, 42, 47), porcelain = rgb(255, 253, 247);
export const tuxedo = {
  bodyWidth: 1.04, cheeks: 1.03, earHeight: 0.93, tailWidth: 1.12,
  ear: ink, inner: rgb(180, 130, 132), iris: rgb(188, 168, 123), nose: rgb(199, 111, 113),
  head(x, y, z) {
    // The curved white blaze narrows between the eyes and opens into the chin.
    const a = Math.abs(x);
    const edge = 9 - 3.5 * a / (1 + 0.14 * a);
    return blend32(ink, porcelain, fade(edge - y) * smoothstep(0, 6, z));
  },
  body(u, h, x) {
    const bib = fade(11.7 - Math.hypot(x, Math.max(0, 1.4 - u) * 16));
    return blend32(ink, porcelain, bib * smoothstep(7, -1, h));
  },
  leg: h => blend32(porcelain, ink, fade(h - 3.1)),
  tail: u => u > 0.82 ? porcelain : ink
};

const honey = rgb(247, 194, 97), caramel = rgb(177, 108, 43);
const tawny = rgb(149, 118, 85), umber = rgb(65, 49, 41), oat = rgb(239, 212, 167);

// Stripes sweep around the sides of the ribcage and taper toward the belly.
function ribStripes(u, h, x, count) {
  const bend = 0.19 * Math.sin(0.15 * h) - 0.21 * Math.sin(0.14 * Math.abs(x));
  const wave = Math.cos(TAU * (count * u + bend));
  return smoothstep(0.37, 0.78, wave) * smoothstep(-16, -7, h) * smoothstep(0, 8, Math.abs(x) + 0.72 * h);
}

export const golden = {
  bodyWidth: 1.05, cheeks: 1.04, earHeight: 0.92, tailWidth: 1.16,
  ear: honey, inner: rgb(230, 137, 100),
  head(x, y, z) {
    const a = Math.abs(x);
    const crown = Math.min(a, Math.abs(a - 4.2 - 0.12 * y));
    const brow = fade(1.12 - crown) * smoothstep(6 + 0.14 * a, 10 + 0.14 * a, y);
    const whisker = Math.min(Math.abs(y - 1.5 + (a - 17) * 0.18), Math.abs(y + 4));
    const cheek = fade(1.05 - whisker) * smoothstep(13.5, 19, a) * smoothstep(-4, 7, z);
    return blend32(honey, caramel, Math.max(brow, cheek));
  },
  body: (u, h, x) => blend32(honey, caramel, ribStripes(u, h, x, 3.2)),
  leg: h => blend32(honey, caramel, fade(0.95 - Math.min(Math.abs(h - 7.5), Math.abs(h - 13.5)))),
  tail: u => blend32(honey, caramel, smoothstep(0.36, 0.82, Math.cos(TAU * u * 4.3)))
};

export const lihua = {
  cheeks: 0.99, earHeight: 1.04, tailWidth: 1.09,
  ear: umber, inner: rgb(197, 134, 111),
  head(x, y, z) {
    const a = Math.abs(x);
    // Split forehead M, dark swept temples and a warm, pale chin.
    const fork = Math.abs(a - 0.3 * (y - 6));
    const m = Math.min(fork, Math.abs(a - 7.5 + 0.45 * Math.cos(y * 0.44)));
    const brow = fade(1.55 - m) * smoothstep(4.5 + a * 0.1, 8 + a * 0.1, y) * smoothstep(-14, -4, z);
    const temple = Math.min(Math.abs(y - 0.55 * (a - 11)), Math.abs(y + 5.8 - 0.24 * (a - 11)));
    const stripe = fade(1.37 - temple) * smoothstep(11, 16, a) * smoothstep(-8, 0, z);
    const chin = fade(8.4 - Math.hypot(x, y + 8)) * smoothstep(3, 10, z);
    const base = blend32(tawny, oat, Math.max(chin, smoothstep(-6, -14, y)));
    return blend32(base, umber, Math.max(brow, stripe));
  },
  body(u, h, x) {
    const ridge = fade(2.35 - Math.abs(x)) * smoothstep(5, 11, h);
    const base = blend32(tawny, oat, smoothstep(-6, -14, h));
    return blend32(base, umber, Math.max(ridge, ribStripes(u, h, x, 3.8)));
  },
  leg(h) {
    const bands = fade(1.2 - Math.min(Math.abs(h - 8), Math.abs(h - 14)));
    return blend32(tawny, umber, Math.max(bands, 0.44 * smoothstep(5, 0, h)));
  },
  tail: u => blend32(tawny, umber, Math.max(smoothstep(-0.1, 0.6, Math.cos(TAU * u * 5)), fade((u - 0.86) * 30)))
};

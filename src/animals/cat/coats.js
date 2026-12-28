import {packRGBA as rgb, blend32} from '../../engine/render/color.js';
import {smoothstep, TAU} from '../../engine/math.js';

const pink = rgb(234, 163, 150);
const fade = d => smoothstep(-0.7, 0.7, d);

// Coordinates are local to the moving head, spine or limb. The pattern follows
// the rig through turns, rolls and stretches without screen-space projection.
export const british = ([blue, slate, light]) => ({
  bodyWidth: 1.09, cheeks: 1.09, earHeight: 0.82, tailWidth: 1.22,
  ear: slate, inner: rgb(196, 147, 150),
  head: (x, y, z) => blend32(blue, light, smoothstep(1, 0, Math.hypot(x / 12, (y + 5) / 8)) * fade(z - 8)),
  body: (u, h) => blend32(blue, slate, smoothstep(2, 16, h) * 0.3),
  leg: h => blend32(slate, blue, smoothstep(0, 10, h)),
  tail: u => blend32(blue, slate, u)
});

const ragEarPink = rgb(248, 186, 196), ragBlue = rgb(124, 184, 228);
export const ragdoll = ([ragFur, ragSaddle, ragMask, ragSaddleMid, ragDeep]) => ({
  bodyWidth: 1.08, cheeks: 1.045, tailWidth: 1.75,
  ear: ragDeep, inner: ragEarPink, iris: ragBlue,
  head(x, y, z) {
    const a = Math.abs(x);
    // Continuous fluffy smoky-brown hood across forehead, temples & outer cheeks (softening toward oat-beige at crown/back)
    let hood = blend32(ragSaddle, ragMask, smoothstep(-6, 9, z));
    hood = blend32(hood, ragDeep, smoothstep(2, 13, z) * smoothstep(5, 14, a) * 0.45);
    // Softly lighten the very back/lower nape toward creamy saddle so the rear matches the back fur
    hood = blend32(hood, ragFur, smoothstep(0, -14, z) * smoothstep(4, -10, y) * 0.65);

    // 1. Short, soft vertical white capsule between the eyes (~1 eye height, gently wider at the nose base)
    const dyCap = y > 4.5 ? y - 4.5 : (y < -2.0 ? -2.0 - y : 0);
    const flare = Math.max(0, 4.5 - y) * 0.36;
    const capsule = smoothstep(6.2 + flare, 2.2 + flare, Math.hypot(x, dyCap)) * smoothstep(1.5, 9.5, z);
    // 2. Soft white muzzle, whisker pads & chin flaring gently downward below the brown outer cheeks
    const muzzleEdge = -1.4 - Math.max(0, a - 6.5) * 0.42;
    const lowerWhite = smoothstep(muzzleEdge + 3.2, muzzleEdge - 3.2, y) * smoothstep(-2.0, 8.0, z);
    const chinWhite = smoothstep(-8.0, -13.5, y);
    return blend32(hood, ragFur, Math.max(capsule, lowerWhite, chinWhite));
  },
  // Pure white chest bib, belly & lower flanks; warm light sandy-taupe saddle across the back & mid-sides
  body: (u, h) => {
    const saddle = smoothstep(-4.5, 5.5, h) * smoothstep(0.96, 0.48, u);
    const shade = blend32(ragSaddle, ragSaddleMid, smoothstep(3, 13, h) * 0.6);
    return blend32(ragFur, shade, saddle * 0.92);
  },
  leg: () => ragFur,
  tail: u => blend32(ragSaddleMid, ragDeep, smoothstep(0.05, 0.85, u))
});

function tabby([base, stripe, white], bib) {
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

export const silver = palette => tabby(palette, false);
export const ginger = palette => tabby(palette, true);

export const tuxedo = ([ink, porcelain]) => ({
  bodyWidth: 1.04, cheeks: 1.03, earHeight: 0.93, tailWidth: 1.12,
  ear: ink, inner: rgb(180, 130, 132), iris: rgb(188, 168, 123), nose: rgb(199, 111, 113),
  head(x, y, z) {
    // Crisp short vertical white capsule between the eyes (~1 eye height, gently wider at the nose base).
    const a = Math.abs(x);
    const dyCap = y > 4.5 ? y - 4.5 : (y < -2.0 ? -2.0 - y : 0);
    const flare = Math.max(0, 4.5 - y) * 0.36;
    const capsule = smoothstep(4.9 + flare, 3.5 + flare, Math.hypot(x, dyCap)) * smoothstep(1.5, 6.5, z);
    const muzzleEdge = -1.4 - Math.max(0, a - 6.5) * 0.42;
    const lowerWhite = smoothstep(muzzleEdge + 1.0, muzzleEdge - 1.0, y) * smoothstep(-1.0, 6.0, z);
    const chinWhite = smoothstep(-8.5, -11.5, y);
    return blend32(ink, porcelain, Math.max(capsule, lowerWhite, chinWhite));
  },
  body(u, h, x) {
    const bib = fade(11.7 - Math.hypot(x, Math.max(0, 1.4 - u) * 16));
    return blend32(ink, porcelain, bib * smoothstep(7, -1, h));
  },
  leg: h => blend32(porcelain, ink, fade(h - 3.1)),
  tail: u => u > 0.82 ? porcelain : ink
});

// Stripes sweep around the sides of the ribcage and taper toward the belly.
function ribStripes(u, h, x, count) {
  const bend = 0.19 * Math.sin(0.15 * h) - 0.21 * Math.sin(0.14 * Math.abs(x));
  const wave = Math.cos(TAU * (count * u + bend));
  return smoothstep(0.37, 0.78, wave) * smoothstep(-16, -7, h) * smoothstep(0, 8, Math.abs(x) + 0.72 * h);
}

export const golden = ([honey, caramel]) => ({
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
});

export const lihua = ([tawny, umber, oat]) => ({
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
});

export const whiteCat = ([fur, irisL, irisR]) => ({
  bodyWidth: 1.05, cheeks: 1.04, earHeight: 0.96, tailWidth: 1.24,
  ear: fur, inner: ragEarPink, irisL, irisR, nose: rgb(235, 146, 152),
  head: () => fur,
  body: () => fur,
  leg: () => fur,
  tail: () => fur
});

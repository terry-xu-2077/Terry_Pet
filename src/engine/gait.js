import { mix, smoothstep, frac } from './math.js';
const {sin, PI, pow} = Math;

// C1 velocity-matched walk foot trajectory:
// Stance (0..duty): constant ground-speed glide from +half to -half (zero slip on screen!)
// Swing  (duty..1): Hermite-continuous peel-off -> smooth low skim -> gentle forward reach & velocity-matched set-down
export function walkFoot(q, stride, duty, liftH) {
  q = frac(q);
  const half = stride * duty * 0.5;
  if (q < duty) {
    return {z: half - stride * q, y: 0, curl: 0, swing: 0};
  }
  const w = (q - duty) / (1 - duty);
  const s = stride * (1 - duty) * 0.30;
  const z = half * (6 * w * w - 4 * w * w * w - 1) - s * w * (1 - w) * (1 - 2 * w);
  const y = liftH * pow(sin(PI * pow(w, 0.82)), 1.22);
  const curl = pow(sin(PI * smoothstep(0.0, 0.82, w)), 1.4);
  return {z, y, curl, swing: sin(PI * w)};
}

// Dynamic rotary gallop foot trajectory for run:
// High-contrast hind push-off -> extended airborne kick/reach -> front-paw strike -> clean separated gather
export function runFoot(q, zFront, zBack, duty, liftH, isFront) {
  q = frac(q);
  if (q < duty) {
    const u = q / duty;
    return {z: mix(zFront, zBack, u), y: 0, curl: 0, stance: 1};
  }
  const w = (q - duty) / (1 - duty);
  let z, y, curl;
  if (isFront) {
    const kick = -sin(PI * smoothstep(0, 0.38, w)) * 3.8;
    const reach = sin(PI * smoothstep(0.55, 1.0, w)) * 3.4;
    z = mix(zBack, zFront, smoothstep(0.06, 0.94, w)) + kick + reach;
    y = liftH * pow(sin(PI * pow(w, 0.82)), 1.15);
    curl = pow(sin(PI * smoothstep(0.0, 0.72, w)), 1.4);
  } else {
    const kick = -sin(PI * smoothstep(0, 0.45, w)) * 6.8;
    z = mix(zBack, zFront, smoothstep(0.14, 0.95, w)) + kick;
    y = liftH * pow(sin(PI * pow(w, 0.78)), 1.15);
    curl = pow(sin(PI * smoothstep(0.18, 0.82, w)), 1.5);
  }
  return {z, y, curl, stance: 0};
}

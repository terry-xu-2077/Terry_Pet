import {duckPose, sides, wings} from './pose.js';
import {walkFoot, runFoot} from '../../engine/gait.js';
import {sinC, cosC, bump, hold4, smoothstep, frac, mix, clamp} from '../../engine/math.js';

// Shift weight to the planted side. The free foot reaches toes-first and
// the head counters the body roll to keep the gaze relatively level.
export function stride(q, fast = false, high = false) {
  const p = duckPose.rest();
  const sway = sinC(q);
  p.body.x = (high ? 4.3 : 2.3) * sway;
  p.body.roll = -(high ? 0.19 : 0.11) * sway;
  p.body.y += (fast ? 2.0 : 1.2) * -cosC(2 * q);
  p.body.pitch = fast ? 0.18 : 0;
  const bob = Math.sin(Math.PI * 2 * frac(q * 2));
  const thrust = smoothstep(0.15, 0.55, frac(q * 2)) * (1 - smoothstep(0.55, 0.95, frac(q * 2)));
  p.head.pitch = (fast ? 0.12 : 0.11) * cosC(2 * q) - p.body.pitch + 0.05 * (thrust - 0.5);
  p.head.roll = -0.68 * p.body.roll;
  p.head.z += (fast ? 5.6 : 2.8) * (thrust - 0.35) + (fast ? 1.4 : 0.7) * bob;
  p.tail.yaw = -0.38 * sway;
  p.tail.pitch = 0.06 + (fast ? 0.10 : 0.05) * -cosC(2 * q);
  wings(p, fast ? -0.34 + 0.34 * sinC(2 * q) : -1.02 + 0.12 * cosC(q), 0, fast ? 0.16 * sinC(2 * q - 0.14) : 0.06 * sinC(q - 0.15));
  for (const [side, sign] of sides) {
    const foot = p[side + 'Foot'];
    const t = frac(q + (sign < 0 ? 0.5 : 0));
    const step = walkFoot(t, fast ? 54 : 29, fast ? 0.4 : 0.56, high ? 13 : fast ? 9 : 6);
    foot.y = step.y;
    foot.z = step.z + (high ? 17 : 4) * step.swing;
    foot.pitch = -(high ? 0.95 : 0.42) * step.swing;
  }
  return p;
}

// A short stance leaves two aerial phases per stride. The free foot pushes
// back, folds under the hip, then reaches forward with the toes lifted.
export const RUN_STRIDE = 96;
export function run(q) {
  const p = duckPose.rest();
  const duty = 0.36, half = RUN_STRIDE * duty / 2;
  const sway = cosC(q - 0.18), spring = -cosC(2 * (q - 0.18));
  p.body.x = 1.6 * sway;
  p.body.y += 1.6 + 3.1 * spring;
  p.body.pitch = 0.37 - 0.065 * spring;
  p.body.roll = -0.09 * sway;
  p.head.pitch = -p.body.pitch + 0.05 * sinC(q * 2);
  p.head.roll = -0.7 * p.body.roll;
  p.head.z += 3 + 1.6 * sinC(2 * q);
  p.tail.pitch = 0.18 + 0.16 * spring;
  p.tail.yaw = -0.26 * sway;
  p.face.open = 0.27 + 0.13 * spring;
  wings(p, 0.06 + 0.97 * cosC(q - 0.11), 6, 0.42 + 0.17 * sinC(q));
  for (const [side, sign] of sides) {
    const t = frac(q + (sign < 0 ? 0.5 : 0));
    const step = runFoot(t, half, -half, duty, 11, true);
    const foot = p[side + 'Foot'];
    foot.z = step.z;
    foot.y = step.y;
    foot.pitch = 0.62 * bump(t, 0.53, 0.15) - 0.54 * bump(t, 0.85, 0.15);
  }
  return p;
}

// Shared with the playground so the feet lift, travel and land at the
// same instants in the studio and in a live interception.
export const TAKEOFF = 0.16, LANDING = 0.84;
export function fly(q) {
  const p = duckPose.rest();
  const t = clamp((q - TAKEOFF) / (LANDING - TAKEOFF));
  const beat = 3 * t;
  const spread = hold4(q, 0.03, TAKEOFF, LANDING, 0.99);
  const glide = hold4(q, 0.13, 0.34, 0.66, LANDING);
  const dip = bump(q, 0.11, 0.11) + 0.9 * bump(q, 0.86, 0.13);
  const reach = bump(q, LANDING, 0.15);
  const air = 4 * t * (1 - t);
  p.root.y = air * (38 - 2.2 * sinC(beat));
  p.body.y -= 6 * dip;
  p.body.pitch = 0.14 * dip + 0.76 * glide + 0.20 * reach;
  p.head.y -= 5 * glide + 5 * reach;
  p.head.z += 5 * glide + 10 * reach;
  p.head.pitch = -p.body.pitch - 0.13 * air + 0.52 * reach;
  p.face.open = 0.35 * air + 0.56 * bump(q, 0.76, 0.09);
  p.tail.pitch = -0.41 * glide + 0.13 * sinC(beat);
  wings(p, mix(-1.1, 0.13 + 1.02 * cosC(beat), spread), 12 * spread, 0.26 * glide + 0.15 * sinC(beat));
  const brake = hold4(q, 0.66, 0.78, 0.83, 0.98);
  for (const [side, sign] of sides) {
    const foot = p[side + 'Foot'];
    foot.y = 9 * glide;
    foot.z = -16 * glide + (11 + sign * 3) * brake;
    foot.pitch = 0.48 * glide - 0.40 * brake;
  }
  return p;
}

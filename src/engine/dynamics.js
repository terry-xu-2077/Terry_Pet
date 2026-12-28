import {bump, clamp, hold4} from './math.js';

// Damped harmonic spring with sub-stepping for stability at low frame rates.
export function createSpring(value = 0) {
  return {value, vel: 0};
}

export function stepSpring(spring, target, k, c, dt, limit = 1) {
  const steps = dt > 0.025 ? 2 : 1;
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    spring.vel += ((target - spring.value) * k - spring.vel * c) * h;
    spring.value = clamp(spring.value + spring.vel * h, -limit, limit);
  }
  return spring.value;
}

// Organic irregular blink generator (normal, optional double blink, and affectionate slow blink).
export function createOrganicBlink(random = Math.random, {
  allowDouble = true,
  minInterval = 2.0,
  maxInterval = 6.0,
  singleDuration = 0.17
} = {}) {
  const span = Math.max(0.2, maxInterval - minInterval);
  let timer = 0;
  let next = Math.max(1.2, minInterval * 0.8) + random() * (span * 0.7);
  let duration = singleDuration;
  let kind = 0; // 0 = single, 1 = double, 2 = slow

  function advance(dt, calm = true) {
    timer += dt;
    if (timer >= next + duration) {
      timer = 0;
      next = minInterval + random() * span;
      const r = random();
      if (calm && r < 0.16) { kind = 2; duration = 0.62; }
      else if (allowDouble && r < 0.32) { kind = 1; duration = 0.34; }
      else { kind = 0; duration = singleDuration; }
    }
    if (timer < next) return 0;
    const u = clamp((timer - next) / Math.max(0.08, duration));
    if (kind === 1) return Math.max(bump(u, 0.24, 0.22), bump(u, 0.76, 0.22));
    if (kind === 2) return hold4(u, 0, 0.32, 0.68, 1);
    return bump(u, 0.48, 0.48);
  }

  return {advance};
}

import {DEG, clamp, smoothstep, wrapAngle} from '../../engine/math.js';
import {LANDING, TAKEOFF} from './locomotion.js';

export function advanceFlight(animal, actor, world, previous, dt) {
  const {scale, bounds} = world;
  const duration = animal.clips.fly.duration;
  const q = actor.clipTime / duration, prev = previous / duration;
  const target = actor.flightTarget;
  if (prev >= LANDING || !target) return;
  const dx = target.x - actor.x, dy = target.y - actor.y;
  const heading = Math.atan2(dx, dy);
  const turn = (q < TAKEOFF ? 800 : 175) * DEG * dt;
  if (Math.hypot(dx, dy) > 35 * scale) {
    actor.yaw = wrapAngle(actor.yaw + clamp(wrapAngle(heading - actor.yaw), -turn, turn));
  }
  if (q <= TAKEOFF) {
    const step = Math.min(Math.hypot(dx, dy) * 0.18, (actor.takeoffSpeed || 0) * dt);
    const point = bounds(actor.x + Math.sin(actor.yaw) * step, actor.y + Math.cos(actor.yaw) * step);
    actor.x = point.x;
    actor.y = point.y;
    return;
  }

  const u = smoothstep(TAKEOFF, LANDING, prev);
  const v = smoothstep(TAKEOFF, LANDING, q);
  const x = target.x - actor.x, y = target.y - actor.y;
  const step = Math.min((v - u) / Math.max(1e-8, 1 - u), 560 * scale * dt / Math.max(1, Math.hypot(x, y)));
  const moved = bounds(actor.x + x * step, actor.y + y * step);
  actor.x = moved.x;
  actor.y = moved.y;

}

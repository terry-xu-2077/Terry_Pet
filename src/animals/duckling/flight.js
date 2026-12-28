import {DEG, clamp, smoothstep, wrapAngle} from '../../engine/math.js';
import {ballTravel, hitBall} from '../../toys/ball.js';
import {LANDING, TAKEOFF} from './locomotion.js';

// Direct actions cross the open side of the field, including on narrow screens.
export function travelTarget(actor, world) {
  const {scale, width, leftX = 0, topY, bottomY, bounds} = world;
  const x = actor.x <= leftX + width / 2 ? leftX + width : leftX;
  const y = actor.y <= (topY + bottomY) / 2 ? bottomY : topY;
  const far = bounds(x, y);
  const dx = far.x - actor.x, dy = far.y - actor.y;
  const k = Math.min(1, 290 * scale / Math.max(1, Math.hypot(dx, dy)));
  return bounds(actor.x + dx * k, actor.y + dy * k);
}

// Track the rolling ball through takeoff, then bank toward the predicted
// contact point. A held ball is never struck. Only the landing frame can hit.
export function advanceFlight(animal, actor, world, previous, dt, random) {
  const {scale, toy, bounds} = world;
  const duration = animal.clips.fly.duration;
  const q = actor.clipTime / duration, prev = previous / duration;
  if (prev >= LANDING) return;
  const chasing = actor.mode === 'tennis' && world.dragId === null;
  const lead = ballTravel(Math.max(0, LANDING - q) * duration);
  const target = chasing
    ? bounds(toy.x + toy.vx * lead, toy.y + toy.vy * lead + 17 * scale)
    : actor.flightTarget;
  if (!target) return;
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

  let end = target;
  let bill;
  if (chasing) {
    bill = animal.solve(animal.sample('fly', LANDING, actor.yaw)).joints.bill;
    end = bounds(target.x - (bill.x + 10 * Math.sin(actor.yaw)) * scale,
      target.y - (17 + bill.y + 8 * Math.cos(actor.yaw)) * scale);
  }
  const u = smoothstep(TAKEOFF, LANDING, prev);
  const v = smoothstep(TAKEOFF, LANDING, q);
  const x = end.x - actor.x, y = end.y - actor.y;
  const step = Math.min((v - u) / Math.max(1e-8, 1 - u), 560 * scale * dt / Math.max(1, Math.hypot(x, y)));
  const moved = bounds(actor.x + x * step, actor.y + y * step);
  actor.x = moved.x;
  actor.y = moved.y;

  if (chasing && q >= LANDING) {
    const gap = Math.hypot(actor.x + bill.x * scale - toy.x, actor.y + bill.y * scale - toy.y);
    if (gap < 10 * scale + 22 * Math.min(1.08, scale * 0.86)) {
      hitBall(toy, world, actor, 1.12 + 0.24 * random(), random);
    }
  }
}

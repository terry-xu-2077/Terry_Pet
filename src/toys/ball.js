import {ballAimSpreadFactor} from '../engine/athletic-traits.js';
import { DEG, clamp } from '../engine/math.js';
const {sin, cos, abs, min, max, hypot} = Math;

// Shared by the ball simulation and the contact frames in the action studio.
export const strikePhase = 0.42, pouncePhase = 0.73;
export const grabTime = 0.33, pullTime = 0.68, pickupDuration = 0.8;

const DRAG = 1.12;

// Integral of the rolling speed multiplier, until the next wall bounce.
export const ballTravel = seconds => (1 - Math.exp(-DRAG * seconds)) / DRAG;

// Time to travel a distance divided by current speed. A rolling ball may stop short.
export const ballArrival = ratio => ratio >= 1 / DRAG ? Infinity : -Math.log1p(-DRAG * ratio) / DRAG;

export function createBall() {
  return {x: 0, y: 0, vx: 0, vy: 0, spin: 0, dragTrail: []};
}

export function updateBall(toy, world, dt) {
  const {width, leftX = 0, topY, bottomY, scale, simTime, dragId} = world;
  const bScale = min(1.08, scale * 0.86);
  if (dragId === null) {
    toy.x += toy.vx * dt;
    toy.y += toy.vy * dt;
    const spd = hypot(toy.vx, toy.vy);
    const spinDir = abs(toy.vx) > 4 ? Math.sign(toy.vx) : (toy.vy >= 0 ? 1 : -1);
    toy.spin += spinDir * spd * dt / max(10, 22 * bScale);
    const damp = Math.exp(-DRAG * (world.ballDragMul ?? 1) * dt);
    toy.vx *= damp; toy.vy *= damp;
    if (spd < 4) { toy.vx = 0; toy.vy = 0; }
    const m = min(width / 3, world.ballMargin ?? 96 * scale);
    const minY = topY;
    const open = world.openEdges;
    const bounce = clamp(world.ballBounce ?? 0.78, 0.4, 0.94);
    let bounced = false;
    if (!open?.left && toy.x < leftX + m)         { toy.x = leftX + m;         toy.vx = abs(toy.vx) * bounce;  bounced = true; }
    if (!open?.right && toy.x > leftX + width - m) { toy.x = leftX + width - m; toy.vx = -abs(toy.vx) * bounce; bounced = true; }
    if (!open?.top && toy.y < minY)      { toy.y = minY;      toy.vy = abs(toy.vy) * bounce;  bounced = true; }
    if (!open?.bottom && toy.y > bottomY)   { toy.y = bottomY;   toy.vy = -abs(toy.vy) * bounce; bounced = true; }
    if (bounced && spd > 140) world.ripple = {x: toy.x, y: toy.y, t: simTime};
  }
}

export function hitBall(toy, world, actor, power, random = Math.random, aim) {
  const {width, leftX = 0, scale, topY, bottomY, simTime} = world;
  const spread = ballAimSpreadFactor(actor.personality?.agility);
  if (aim) {
    const angle = Math.atan2(aim.y - toy.y, aim.x - toy.x) + (random() * 2 - 1) * aim.spread * spread;
    const dx = cos(angle), dy = sin(angle) / 0.72;
    const speed = min(500, width * 0.80) * power / hypot(dx, dy);
    toy.vx = dx * speed;
    toy.vy = dy * speed * 0.72;
    toy.aimedShotAt = simTime;
    world.ripple = {x: toy.x, y: toy.y, t: simTime};
    return;
  }
  let ax = toy.x - actor.x, ay = toy.y - actor.y;
  const al = hypot(ax, ay);
  if (al < 1) { ax = sin(actor.yaw); ay = cos(actor.yaw); }
  else { ax /= al; ay /= al; }
  const jitter = (random() - 0.5) * 44 * DEG * spread;
  const cj = cos(jitter), sj = sin(jitter);
  let vx = ax * cj - ay * sj;
  let vy = ax * sj + ay * cj;
  const edgeX = min(width / 3, 130 * scale);
  if ((toy.x < leftX + edgeX && vx < -0.35) || (toy.x > leftX + width - edgeX && vx > 0.35)) {
    const ty = toy.y > (topY + bottomY) * 0.5 ? -1 : 1;
    vx = (toy.x < leftX + edgeX ? 1 : -1) * 0.25 + ax * 0.25;
    vy = ty * 0.92;
  }
  if (vx * ax + vy * ay < 0.15) {
    vx = ax * 0.8 + vx * 0.2;
    vy = ay * 0.8 + vy * 0.2;
  }
  const vl = hypot(vx, vy) || 1;
  const baseSpd = min(500, width * 0.80) * power;
  toy.vx = (vx / vl) * baseSpd;
  toy.vy = (vy / vl) * baseSpd * 0.72;
  world.ripple = {x: toy.x, y: toy.y, t: simTime};
}

export function dragBall(toy, world, x, y, now) {
  const {width, leftX = 0, scale, topY, bottomY, ballMargin = scale * 46, openEdges: open} = world;
  const nx = clamp(x, open?.left ? -Infinity : leftX + ballMargin, open?.right ? Infinity : leftX + width - ballMargin);
  const ny = clamp(y, open?.top ? -Infinity : topY, open?.bottom ? Infinity : bottomY);
  const dx = nx - toy.x, dy = ny - toy.y;
  const bScale = min(1.08, scale * 0.86);
  toy.spin += dx / max(10, 26 * bScale);
  toy.x = nx; toy.y = ny;
  toy.vx = dx * 28; toy.vy = dy * 28;
  toy.dragTrail.push({x: nx, y: ny, t: now});
  while (toy.dragTrail.length > 8 && now - toy.dragTrail[0].t > 120) toy.dragTrail.shift();
}

export function throwBall(toy, now, spec = null) {
  const trail = toy.dragTrail.filter(pt => now - pt.t <= 95);
  toy.vx = toy.vy = 0;
  if (trail.length >= 2) {
    const first = trail[0], last = trail[trail.length - 1];
    const dt = max(0.012, (last.t - first.t) / 1000);
    const inertia = spec?.inertia ?? 1;
    let vx = ((last.x - first.x) / dt) * inertia;
    let vy = ((last.y - first.y) / dt) * inertia;
    const spd = hypot(vx, vy);
    const maxThrow = 1280 * inertia;
    if (spd > maxThrow) { vx = vx / spd * maxThrow; vy = vy / spd * maxThrow; }
    toy.vx = spd > 35 ? vx : 0;
    toy.vy = spd > 35 ? vy : 0;
  }
  toy.dragTrail = [];
}

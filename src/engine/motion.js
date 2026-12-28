import { DEG, clamp, mix, smoothstep, wrapAngle, follow } from './math.js';
const {sin, cos, sqrt, abs, min, max} = Math;

export function steer(actor, dt, config, input) {
  const {heading, canMove, aim, dist, stopDist, scale, speedFactor, bounds, externalMotion, pursuit, runTired} = input;
  const {maxTurn, walk, run, accelerate, brake, decelerate, near, far} = config;
  let wantedYaw = actor.yaw;
  if (canMove && (actor.following || aim)) wantedYaw = heading;

  const yawErr = wrapAngle(wantedYaw - actor.yaw);
  const turnActive = canMove && (actor.following || (aim && abs(yawErr) > 6 * DEG));
  const desiredTurn = turnActive ? clamp(yawErr * 7.2, -maxTurn, maxTurn) : 0;
  actor.turnRate = mix(actor.turnRate, desiredTurn, follow(14, dt));
  actor.yaw = wrapAngle(actor.yaw + actor.turnRate * dt);

  const maxWalk = walk * scale * speedFactor;
  const maxRun  = run * scale * speedFactor;
  const runFactor = smoothstep(near * scale, far * scale, dist);
  const speedCap = runTired ? maxWalk : pursuit == null ? mix(maxWalk, maxRun, runFactor) :
    mix(maxWalk * 0.85, run * scale * 0.92, pursuit * smoothstep(20 * scale, 54 * scale, dist));
  const gap = max(0, dist - stopDist);
  const brakeLimit = sqrt(2 * brake * scale * gap);
  const align = max(0, cos(yawErr));
  const wantedSpeed = (canMove && actor.following) ? min(speedCap, brakeLimit) * align : 0;

  const prevSpeed = actor.speed;
  const accel = wantedSpeed > actor.speed ? accelerate * scale : decelerate * scale;
  actor.speed += clamp(wantedSpeed - actor.speed, -accel * dt, accel * dt);
  if (actor.speed < 1.5) actor.speed = 0;

  if (!externalMotion) {
    const stepDist = actor.speed * dt;
    const nextPos = bounds(actor.x + sin(actor.yaw) * stepDist, actor.y + cos(actor.yaw) * stepDist);
    actor.x = nextPos.x; actor.y = nextPos.y;
  }
  return {maxWalk, prevSpeed, yawErr, maxTurn};
}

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

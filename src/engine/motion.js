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
    mix(maxWalk * 0.83, run * scale * 0.90, pursuit * smoothstep(40 * scale, 102 * scale, dist));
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

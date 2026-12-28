import {ballReactionDelay} from '../engine/athletic-traits.js';
import {clamp, wrapAngle} from '../engine/math.js';
import {ballArrival} from '../toys/ball.js';

// Predict the closest pass along the current rolling trajectory, in pet-sized units.
export function readBall(actor, toy, scale, agility) {
  const dx = actor.x - toy.x, dy = actor.y - toy.y;
  const speed = Math.hypot(toy.vx, toy.vy);
  if (speed < 38 * scale) return null;
  const ux = toy.vx / speed, uy = toy.vy / speed;
  const along = dx * ux + dy * uy;
  const across = (dy * ux - dx * uy) / scale;
  const eta = along > 0 ? ballArrival(along / speed) : Infinity;
  return {
    speed: speed / scale, eta, miss: Math.abs(across),
    incoming: eta <= 0.85 && Math.abs(across) < 105,
    angle: Math.abs(wrapAngle(Math.atan2(-dx, -dy) - actor.yaw)),
    delay: ballReactionDelay(agility ?? 0.5),
    escape(bounds) {
      // Prefer the near side of the path, but never sidestep into a wall.
      const side = across < 0 ? -1 : 1;
      for (const sign of [side, -side]) {
        const step = (sign * 94 - across) * scale;
        const p = bounds(actor.x - uy * step, actor.y + ux * step);
        if (sign * ((p.y - toy.y) * ux - (p.x - toy.x) * uy) >= 66 * scale) return p;
      }
      return null;
    }
  };
}

export function scoreBall(scores, ball, {actor, traits, bounds, engaged, nearby}, reacting) {
  const incoming = ball?.incoming;
  const moving = Boolean(ball);
  const interest = actor.ballInterest ?? 0;
  const energy = 1 - (actor.runFatigue ?? 0);
  const shy = traits.shyness ?? 0.35;
  const threat = incoming && ball.miss < 58;
  const reachable = incoming && ball.miss < 46 && ball.eta >= 0.115 &&
    ball.angle < 0.65 + ball.eta * 3.5 && !actor.runTired;
  const escape = threat && !reacting ? ball.escape(bounds) : null;

  scores.watch = moving && (reacting || threat || !engaged) ?
    (reacting ? 0.72 : 0.32) + 0.12 * (traits.curiosity ?? 0.5) : 0;
  scores.chase = nearby && engaged && !reacting && !threat ?
    0.36 + 0.42 * interest + 0.10 * energy : 0;
  scores.intercept = reachable && !reacting && engaged ?
    0.48 + 0.38 * interest + 0.16 * energy - 0.16 * shy - 0.09 * ball.angle : 0;
  scores.evade = escape ? 0.28 + 0.39 * shy + 0.25 * clamp(ball.speed / 600) +
    0.16 * (1 - energy) + (reachable && engaged ? 0 : 0.18) : 0;
  return escape;
}

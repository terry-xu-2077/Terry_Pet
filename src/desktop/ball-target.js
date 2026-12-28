import {clamp} from '../engine/math.js';
import {getBallSpec} from '../lan/balls.js';
import {readBall} from '../behavior/ball.js';

const MIN_LOCK_SECONDS = 1.1;

// Score all visible desktop balls and choose the best target for one pet.
// Balances fresh user throws, incoming threats, distance, motion, ball-type affinity,
// lock stickiness (anti-thrash), and multi-pet spread.
export function scoreDesktopBall(actor, ball, {scale = 1, currentId = null, lockedUntil = 0, time = 0, peers = [], traits = {}} = {}) {
  if (!ball || ball.hidden || ball.held) return -Infinity;
  const sc = Math.max(0.4, scale);
  const dx = ball.x - actor.x, dy = ball.y - actor.y;
  const dist = Math.hypot(dx, dy);
  const speed = Math.hypot(ball.vx || 0, ball.vy || 0) / sc;
  const spec = getBallSpec(ball.ballType);
  const playful = traits.playful ?? 0.55;

  // Distance + motion + ball type preference (yarn 1.48x, bouncy 1.30x, tennis 1.22x, etc.)
  const near = clamp(1 - dist / (760 * sc), 0, 1);
  const moving = clamp(speed / 260, 0, 1);
  const typeScore = (spec.interestMul ?? 1) * (0.28 + 0.24 * playful);
  let score = near * 0.54 + moving * 0.38 + typeScore;

  // Freshly thrown ball or fast incoming trajectory gets immediate top priority.
  const fresh = Boolean(ball.freshCue);
  if (fresh) score += 0.85;
  const incoming = readBall(actor, ball, sc, traits.agility);
  if (incoming?.incoming) score += 0.72;

  // Lock stickiness prevents thrashing between two similar balls.
  if (currentId !== null && ball.id === currentId) {
    score += time < lockedUntil ? 0.46 : 0.22;
  }

  // Multi-pet spread: slightly de-prioritize a ball another pet is already right next to,
  // unless it was just thrown (pets still happily scramble for a fresh throw).
  if (peers.length && !fresh) {
    const crowded = peers.some(peer => {
      if (peer.airborne) return false;
      const peerDist = Math.hypot(ball.x - peer.x, ball.y - peer.y);
      return peerDist < 95 * sc && peerDist < dist - 10 * sc;
    });
    if (crowded) score -= 0.24;
  }

  return score;
}

export function pickDesktopBall(actor, balls, options = {}) {
  const {currentId = null, lockedUntil = 0, time = 0, playZone = null, pointInPolygon = null} = options;
  let best = null;
  let bestScore = -Infinity;
  for (const ball of balls) {
    if (!ball || ball.hidden || ball.held) continue;
    if (playZone && pointInPolygon && !pointInPolygon(ball.x, ball.y, playZone)) continue;
    const s = scoreDesktopBall(actor, ball, options);
    if (s > bestScore) {
      bestScore = s;
      best = ball;
    }
  }
  if (!best) return {ball: null, lockedUntil: 0};
  const nextLock = best.id === currentId ? lockedUntil : time + MIN_LOCK_SECONDS;
  return {ball: best, lockedUntil: nextLock};
}

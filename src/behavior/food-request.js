import {clamp, wrapAngle} from '../engine/math.js';

const quietSeconds = 30 * 60;
const approachSeconds = 12;

// An invitation is transient. Only the quiet period survives a restart.
export function createFoodRequest() {
  let started = null, quietUntil = 0;

  function available(time, care) {
    return started !== null || (time >= quietUntil && !care.foodRequestMuted);
  }

  function advance(dt, wanted, world, behavior, animal, care) {
    const {simTime, rawCursor, scale} = world;
    const {actor} = behavior;
    const dx = rawCursor.x - actor.x, dy = rawCursor.y - actor.y;
    const distance = Math.hypot(dx, dy);
    const asking = actor.mode === 'beg';
    if (!wanted || (started !== null && (asking
      ? distance > 116 * scale || actor.clipTime >= 2 * animal.clips.beg.duration
      : simTime - started >= approachSeconds))) {
      if (started !== null) {
        quietUntil = simTime + quietSeconds;
        care.muteFoodRequests?.(quietSeconds);
        started = null;
        world.pointer = null;
        if (asking) behavior.selectMode('follow');
      }
      return null;
    }
    if (started === null) {
      if (!available(simTime, care)) return null;
      started = simTime;
      // Reserve the reminder for one pet even when several become hungry together.
      care.muteFoodRequests?.(quietSeconds);
    }
    if (!asking && (actor.mode !== 'follow' || actor.autoPlay || actor.returning)) behavior.selectMode('follow');
    if (!asking && distance > 88 * scale) {
      const gap = 60 * scale / distance;
      return {target: {x: rawCursor.x - dx * gap, y: rawCursor.y - dy * gap}};
    }
    const turn = distance > 2 * scale ? wrapAngle(Math.atan2(dx, dy) - actor.yaw) : 0;
    actor.yaw = wrapAngle(actor.yaw + clamp(turn, -4.5 * dt, 4.5 * dt));
    if (!asking && Math.abs(turn) < 0.16 && actor.speed < 10 * scale) behavior.selectMode('beg');
    return {target: null};
  }

  return {available, advance};
}

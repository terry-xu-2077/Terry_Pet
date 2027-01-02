import {clamp} from '../engine/math.js';
import {inPetGrabArea, petGrabArea} from './pet-grab.js';

export function yarnTouchesPet(from, to, actor, scale) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? clamp(((actor.x - from.x) * dx + (actor.y - from.y) * dy) / lengthSquared) : 0;
  return Math.hypot(from.x + dx * t - actor.x, from.y + dy * t - actor.y) <= 43 * scale;
}

export function createPetNap(random = Math.random) {
  let strokes = 0;
  let remaining = null;
  let settle = 0;
  let cooldown = 0;

  function reset() {
    remaining = null;
    strokes = 0;
    cooldown = 4;
  }

  function advance(dt, actor, {cursor, scale, species, canDoze, bumped, held, allowDoze = () => true}) {
    cooldown = Math.max(0, cooldown - dt);
    const stroking = cursor.speed >= 15 && cursor.speed <= 505 &&
      inPetGrabArea(cursor.x, cursor.y, petGrabArea(actor, scale, species));
    const asleep = actor.clip === 'sleep';
    const lyingDown = actor.clip === 'lieDown';
    if (remaining !== null) {
      if (asleep) {
        remaining -= dt;
        settle -= dt;
      }
      strokes = settle <= 0 && stroking ? strokes + dt : 0;
      if (held || bumped || strokes >= 0.28 || remaining <= 0) {
        reset();
        return {wake: true};
      }
      return {active: true};
    }
    strokes = !cooldown && canDoze && stroking ? strokes + dt : Math.max(0, strokes - dt * 1.7);
    if (!held && (asleep || lyingDown || strokes >= 2.1)) {
      if (!asleep && !lyingDown && !allowDoze()) { strokes = 0; return {}; }
      remaining = 5 + random() * 25;
      settle = 0.55;
      strokes = 0;
      return {active: true, enter: !lyingDown && (!asleep || actor.mode !== 'sleep')};
    }
    return {};
  }

  return {advance, reset};
}

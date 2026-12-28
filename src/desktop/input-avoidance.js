import {clamp} from '../engine/math.js';

export function desktopInputZone(input, scale) {
  if (!input) return null;
  const {bounds, caret} = input;
  const nearby = caret && {
    left: caret.x - 180 * scale, right: caret.x + 160 * scale,
    top: caret.y - 32 * scale, bottom: caret.y + 30 * scale
  };
  const field = bounds && (bounds.bottom - bounds.top <= 140 * scale || !nearby) ? bounds : nearby;
  return field && {
    left: field.left - 72 * scale, right: field.right + 72 * scale,
    top: field.top - 32 * scale, bottom: field.bottom + 88 * scale
  };
}

export function coversInput(point, zone) {
  return Boolean(zone && point.x > zone.left && point.x < zone.right &&
    point.y > zone.top && point.y < zone.bottom);
}

export function crossesInput(from, to, zone) {
  if (!zone) return false;
  let enter = 0, exit = 1;
  for (const [key, min, max] of [['x', zone.left, zone.right], ['y', zone.top, zone.bottom]]) {
    const motion = to[key] - from[key];
    if (!motion) {
      if (from[key] <= min || from[key] >= max) return false;
      continue;
    }
    const a = (min - from[key]) / motion, b = (max - from[key]) / motion;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
  }
  return enter < exit;
}

export function routeAroundInput(from, to, zone, bounds, gap) {
  const inside = coversInput(from, zone);
  if (!zone || (!inside && (!to || !crossesInput(from, to, zone)))) return to;
  if (!inside && coversInput(to, zone)) return null;
  const goal = to ?? from;
  const left = zone.left - gap, right = zone.right + gap;
  const top = zone.top - gap, bottom = zone.bottom + gap;
  const candidates = [
    {x:left, y:clamp(goal.y, top, bottom)}, {x:right, y:clamp(goal.y, top, bottom)},
    {x:clamp(goal.x, left, right), y:top}, {x:clamp(goal.x, left, right), y:bottom},
    {x:left, y:top}, {x:right, y:top}, {x:left, y:bottom}, {x:right, y:bottom}
  ].map(point => bounds(point.x, point.y));
  const cost = point => Math.hypot(point.x - from.x, point.y - from.y) +
    0.7 * Math.hypot(point.x - goal.x, point.y - goal.y);
  const exits = candidates.filter(point => !coversInput(point, zone) &&
    (inside || (!crossesInput(from, point, zone) && Math.hypot(point.x - from.x, point.y - from.y) > gap * 0.25)));
  exits.sort((a, b) => cost(a) - cost(b));
  return exits[0] ?? null;
}

// Pick a resting place once the owner moves away. Small caret movements need no new path.
export function companionTarget(actor, focus, zone, scale, bounds) {
  const distance = Math.hypot(actor.x - focus.x, actor.y - focus.y);
  if (distance <= 320 * scale && !coversInput(actor, zone)) return null;
  const gap = 165 * scale;
  const target = bounds(focus.x + (actor.x < focus.x ? -gap : gap), focus.y + gap);
  if (!coversInput(target, zone)) return target;
  return routeAroundInput(target, null, zone, bounds, 26 * scale);
}

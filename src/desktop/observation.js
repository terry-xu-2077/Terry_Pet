import {clamp, follow, mix, smoothstep, wrapAngle} from '../engine/math.js';

export function isDesktopIdle(actor) {
  return (actor.mode === 'follow' || actor.mode === 'sit') &&
    (actor.clip === 'idle' || actor.clip === 'sit') &&
    actor.blend >= 1 && actor.speed < 0.5 && actor.lift <= 0 &&
    !actor.grabbed && !actor.following && !actor.autoPlay && !actor.returning &&
    !(actor.meowTime >= 0 || actor.quackTime >= 0);
}

export function createDesktopIdleFacing(random = Math.random) {
  let wait;
  let turn;

  function advance(dt, actor, idle) {
    if (!idle) {
      wait = undefined;
      turn = undefined;
      return;
    }

    if (!turn) {
      const angle = wrapAngle(actor.yaw);
      if (Math.abs(angle) < 1.55) {
        wait = undefined;
        return;
      }
      wait = (wait ?? (3.5 + 3 * random())) - dt;
      if (wait > 0) return;
      const side = Math.sign(angle);
      const target = side * (0.60 + 0.38 * random());
      const delta = wrapAngle(target - angle);
      turn = {from: angle, delta, time: 0, duration: Math.max(0.65, Math.abs(delta) / 1.5)};
    }

    turn.time += dt;
    actor.yaw = wrapAngle(turn.from + turn.delta * smoothstep(0, turn.duration, turn.time));
    if (turn.time >= turn.duration) {
      turn = undefined;
      wait = undefined;
    }
  }

  return {advance};
}

function nearestWindowEdge(actor, rect, display) {
  if (!rect || rect.right <= display.left || rect.left >= display.right ||
      rect.bottom <= display.top || rect.top >= display.bottom) return null;
  const x = clamp(actor.x, rect.left, rect.right);
  const y = clamp(actor.y, rect.top, rect.bottom);
  const points = [
    {x: rect.left, y}, {x: rect.right, y}, {x, y: rect.top}, {x, y: rect.bottom}
  ].filter(point => point.x >= display.left && point.x <= display.right &&
    point.y >= display.top && point.y <= display.bottom);
  const distance = point => Math.hypot(point.x - actor.x, point.y - actor.y);
  return points.reduce((best, point) => !best || distance(point) < distance(best) ? point : best, null);
}

export function createDesktopObservation(random = Math.random) {
  let target;
  let remaining = 0;
  let yaw = 0;
  let pitch = 0;
  let weight = 0;

  function advance(dt, actor, {cursor, peers, yarn, window, display, scale, allowLook} = {}) {
    remaining -= dt;
    if (!cursor) {
      target = null;
      remaining = 0;
    } else if (!target || remaining <= 0) {
      const distance = point => Math.hypot(point.x - actor.x, point.y - actor.y) / scale;
      const candidates = [];
      const add = (point, interest, reach) => {
        if (!point) return;
        const range = distance(point);
        if (range > 24 && range < reach) {
          const angle = wrapAngle(Math.atan2(point.x - actor.x, point.y - actor.y) - actor.yaw);
          candidates.push({point, score: interest - range / reach - Math.abs(angle) * 0.24 + random() * 0.65});
        }
      };
      add(cursor, cursor.speed > 24 ? 1.7 : 1.0, 420);
      add(yarn, yarn?.speed > 24 ? 2.5 : 0.85, 410);
      for (const peer of peers) add(peer, 1.8, 420);
      add(nearestWindowEdge(actor, window, display), 1.35, 560);
      if (candidates.length && (allowLook ? allowLook() : random() < 0.82)) {
        const point = candidates.reduce((best, next) => next.score > best.score ? next : best).point;
        target = {x: point.x, y: point.y};
        if (point === cursor) {
          remaining = 0.55 + random() * 0.6;
        } else {
          remaining = 1.5 + random() * 2.7;
        }
      } else {
        const angle = actor.yaw + (random() - 0.5) * 1.85;
        remaining = 1.5 + random() * 2.7;
        target = {
          x: clamp(actor.x + Math.sin(angle) * 200 * scale, display.workLeft, display.workRight),
          y: clamp(actor.y + Math.cos(angle) * 200 * scale, display.workTop, display.workBottom)
        };
      }
    }

    const angle = target ? wrapAngle(Math.atan2(target.x - actor.x, target.y - actor.y) - actor.yaw) : 0;
    const aim = clamp(angle, -0.85, 0.85);
    yaw = mix(yaw, aim, follow(4, dt));
    pitch = mix(pitch, target ? clamp((target.y - actor.y) / (950 * scale), -0.14, 0.14) : 0, follow(3, dt));
    weight = mix(weight, target ? 1 : 0, follow(6, dt));
    return {yaw, pitch, weight};
  }

  return {advance};
}

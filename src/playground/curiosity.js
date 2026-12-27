import {clamp, mix, TAU} from '../engine/math.js';

export function chooseInterestPoint(actor, {points, bounds, scale, curiosity, previous, random = Math.random}) {
  const candidates = points.map(point => {
    const target = bounds(point.x, point.y);
    const dx = target.x - actor.x, dy = target.y - actor.y;
    const range = Math.hypot(dx, dy) / scale;
    const continuity = (Math.sin(actor.yaw) * dx + Math.cos(actor.yaw) * dy) / Math.max(1, range * scale);
    const lastVisited = previous && Math.hypot(target.x - previous.x, target.y - previous.y) < 148 * scale;
    return {...target, feature:point, range, score: (point.interest ?? 0.5) * mix(0.5, 1.2, curiosity) +
      continuity * 0.3 + random() * 0.42 - (lastVisited ? 0.9 : 0)};
  }).filter(point => point.range > 132 && point.range < 560);
  if (candidates.length) return candidates.reduce((best, point) => point.score > best.score ? point : best);
  const bearing = actor.yaw + (random() - 0.5) * TAU * 0.48;
  for (const angle of [bearing, bearing + 1.3, bearing - 1.3, bearing + Math.PI]) {
    const distance = mix(210, 355, curiosity) * scale;
    const point = bounds(actor.x + Math.sin(angle) * distance, actor.y + Math.cos(angle) * distance);
    if (Math.hypot(point.x - actor.x, point.y - actor.y) >= 120 * scale) return point;
  }
  return bounds(actor.x + Math.sin(bearing) * 160 * scale, actor.y + Math.cos(bearing) * 160 * scale);
}

export function desktopInterestPoints(actor, display, window, yarn, scale) {
  const {workLeft:l, workRight:r, workTop:t, workBottom:b} = display;
  const clearance = 115 * scale;
  const nearestX = clamp(actor.x, l + clearance, r - clearance);
  const nearestY = clamp(actor.y, t + clearance, b - clearance);
  const points = [
    {x:nearestX + clearance, y:b - clearance * 0.6, kind:'edge', interest:0.62},
    {x:nearestX - clearance, y:b - clearance * 0.6, kind:'edge', interest:0.57},
    {x:nearestX, y:t + clearance, kind:'edge', interest:0.44},
    {x:l + clearance, y:nearestY, kind:'edge', interest:0.48},
    {x:r - clearance, y:nearestY, kind:'edge', interest:0.49}
  ];
  if (window) {
    const {left, right, top, bottom} = window;
    const x = clamp(actor.x, left, right), y = clamp(actor.y, top, bottom);
    for (const point of [{x:left,y},{x:right,y},{x,y:top},{x,y:bottom}]) {
      if (point.x >= l && point.x <= r && point.y >= t && point.y <= b) {
        points.push({...point, kind:'window', interest:0.84});
      }
    }
  }
  if (yarn) {
    const dx = actor.x - yarn.x, dy = actor.y - yarn.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 140 * scale) {
      const step = 46 * scale / distance;
      points.push({x:yarn.x + dx * step, y:yarn.y + dy * step, focus:yarn, kind:'ball', interest:0.92});
    }
  }
  return points;
}

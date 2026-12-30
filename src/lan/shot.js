import {clamp, DEG} from '../engine/math.js';

// Maximum angular error in degrees. Lower values give steadier automatic shots.
const shotError = {
  raccoon:5.6, crab:6.8, snail:12.1, bee:7.6, turtle:8.1, gecko:5.8, chameleon:4.9,
  chick: 10.7, shiba: 5.2, corgi: 7.2, husky: 9.1, beagle: 5.3, retriever: 4.6, dalmatian: 5.7,
  poodle: 7.7, borderCollie: 3.2, dachshund: 8.3, dino: 8.8, cornSnake: 9.4,
  lamb: 10.8, rabbit: 6.3, cockatiel: 8.4,
  ginger: 7, siamese: 4, british: 10, silver: 5,
  ragdoll: 12, tuxedo: 6, golden: 8, lihua: 3, whiteCat: 6.5,
  duckling: 14, whiteDuck: 11, mallard: 9, frog: 13, naiwaFrog: 13.5, orangeFrog: 12.5,
  goldenHamster: 11.5, silverHamster: 10.5, greyHamster: 10.2
};
const stanceAngles = [0, -32, 32, -64, 64, -96, 96];

const {hypot, sin, cos, max, min} = Math;

function segmentDistance(x, y, from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const t = clamp(((x - from.x) * dx + (y - from.y) * dy) / max(1, dx * dx + dy * dy));
  return hypot(x - from.x - t * dx, y - from.y - t * dy);
}

export function planGoalShot(world, actor, animalId, goal, facilities, standOff, petId = '') {
  const {toy, scale, bounds} = world;
  const {x, y} = toy;
  const rearClearance = standOff - 9 * scale;
  const needsReset = y >= goal.yFront - 3 * scale;
  const aimY = needsReset ? goal.yFront - 140 * scale : goal.yFront + 8 * scale;
  const aimXs = needsReset ? [goal.x] : [goal.x, goal.x - goal.halfW * 0.48, goal.x + goal.halfW * 0.48];
  let best;

  for (const aimX of aimXs) {
    const dx = aimX - x, dy = aimY - y;
    const range = max(1, hypot(dx, dy));
    const ux = dx / range, uy = dy / range;
    const aim = {x: aimX, y: aimY};
    let blocked = 0;
    for (const fac of facilities) {
      const clearance = fac.radius * 0.86 + 16 * fac.scale;
      blocked += max(0, clearance - segmentDistance(fac.x, fac.y, toy, aim));
    }
    for (const turn of stanceAngles) {
      const co = cos(turn * DEG), si = sin(turn * DEG);
      const stance = bounds(x - (ux * co - uy * si) * standOff, y - (uy * co + ux * si) * standOff);
      const rx = x - stance.x, ry = y - stance.y;
      const len = hypot(rx, ry);
      if (len < rearClearance) continue;
      let crowding = 0;
      for (const fac of facilities) {
        crowding += max(0, fac.radius * 0.72 - hypot(stance.x - fac.x, stance.y - fac.y));
      }
      const alignment = (ux * rx + uy * ry) / len;
      const cost = 3 * blocked + 2 * crowding + 140 * scale * (1 - alignment)
        + 0.32 * hypot(stance.x - actor.x, stance.y - actor.y) + 0.18 * Math.abs(aimX - goal.x);
      if (!best || cost < best.cost) best = {stance, range, aim, cost};
    }
  }

  if (!best) return {approach: bounds(x, y), ready: false};
  const {stance, aim, range} = best;
  const ax = actor.x - x, ay = actor.y - y;
  const sx = stance.x - x, sy = stance.y - y;
  const distance = hypot(ax, ay);
  const cosine = (ax * sx + ay * sy) / max(1, distance * hypot(sx, sy));
  const ready = cosine > 0.92 && distance >= rearClearance && distance <= standOff + 10 * scale;
  let approach = stance;
  if (!ready && segmentDistance(x, y, actor, stance) < rearClearance) {
    // Approach from the nearer open side so the pet doesn't push the ball while getting behind it.
    const radius = standOff + 24 * scale;
    let bestCost = Infinity;
    for (const angle of [-55, 55]) {
      const co = cos(angle * DEG), si = sin(angle * DEG);
      const vx = distance > 1 ? ax / distance : sx / standOff;
      const vy = distance > 1 ? ay / distance : sy / standOff;
      const side = bounds(x + (vx * co - vy * si) * radius, y + (vy * co + vx * si) * radius);
      const clearance = segmentDistance(x, y, actor, side);
      const cost = hypot(side.x - stance.x, side.y - stance.y)
        + 5 * max(0, rearClearance - clearance) + max(0, radius - hypot(side.x - x, side.y - y));
      if (cost < bestCost) { approach = side; bestCost = cost; }
    }
  }
  // A small, stable offset also distinguishes pets of the same breed.
  let seed = 0;
  for (const letter of petId) seed = (Math.imul(seed, 31) + letter.codePointAt(0)) >>> 0;
  const individualError = petId ? ((seed % 101) / 100 - 0.5) * 0.6 : 0;
  return {
    approach,
    ready,
    aim: {...aim, spread: ((shotError[animalId] ?? 8) + individualError) * DEG},
    power: min(1.65, 0.72 + range / 430)
  };
}

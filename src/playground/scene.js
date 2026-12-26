import {animals} from '../animals/catalog.js';
import { createBall, updateBall, dragBall, throwBall } from '../toys/ball.js';
import { clamp } from '../engine/math.js';
const {min, max, hypot} = Math;

// The world is owned by one playground. Resizing and drawing never advance a clock.
export function createPlayground({random = Math.random} = {}) {
  const world = {
    width: 0, height: 0, scale: 1, topY: 0, bottomY: 0, speedFactor: 1, simTime: 0,
    rawCursor: {x: 0, y: 0, speed: 0}, pointer: null, ripple: null, dragId: null, grabId: null,
    toy: createBall(), bounds
  };
  let animal = animals[0];
  let behavior = animal.createBehavior(animal, world, random);
  let actor = behavior.actor;
  const {toy, rawCursor} = world;
  let lastPointTime = 0;
  let pose = behavior.evaluate(0);

  function bounds(px, py) {
    const {scale, width, topY, bottomY} = world;
    const m = scale * 92;
    return {x: clamp(px, m, width - m), y: clamp(py, topY, bottomY)};
  }

  function resize(width, height, scale, topY, bottomY) {
    const ow = world.width || width, oh = world.height || height;
    Object.assign(world, {width, height, scale, topY, bottomY});
    actor.x = actor.x ? actor.x * width / ow : width * 0.5;
    actor.y = actor.y ? actor.y * height / oh : (topY + bottomY) * 0.52;
    ({x: actor.x, y: actor.y} = bounds(actor.x, actor.y));
    toy.x = clamp(toy.x ? toy.x * width / ow : actor.x + min(240, width * 0.28), 32, width - 32);
    toy.y = clamp(toy.y ? toy.y * height / oh : actor.y + 12, topY, bottomY);
    if (world.pointer) world.pointer = bounds(world.pointer.x, world.pointer.y);
    behavior.resetFeet();
    pose = behavior.evaluate(0);
  }

  function canGrabPet(x, y) {
    if (world.dragId !== null || world.grabId !== null) return false;
    if (hypot(x - toy.x, y - toy.y) < 42) return false;
    const sc = max(0.4, world.scale);
    const liftPx = (actor.lift || 0) * sc * 0.927;
    const isCat = animal.species === '猫';
    const neckX = Math.sin(actor.yaw || 0) * (isCat ? 9 : 4) * sc;
    const neckY = (isCat ? 40 : 34) * sc * 0.927;
    const gx = (x - (actor.x + neckX)) / (28 * sc);
    const gy = (y - (actor.y - neckY - liftPx)) / (24 * sc);
    return gx * gx + gy * gy <= 1;
  }

  function inPetHover(x, y) {
    if (animal.species !== '猫' || world.dragId !== null || world.grabId !== null) return false;
    const sc = max(0.4, world.scale);
    const hx = (x - actor.x) / (44 * sc);
    const hy = (y - (actor.y - 32 * sc)) / (38 * sc);
    return hx * hx + hy * hy <= 1;
  }

  function move(x, y, now, id) {
    const dt = max(0.008, (now - lastPointTime) / 1000);
    rawCursor.speed = hypot(x - rawCursor.x, y - rawCursor.y) / dt;
    rawCursor.x = x; rawCursor.y = y; lastPointTime = now;
    if (world.dragId !== null && id === world.dragId) dragBall(toy, world, x, y, now);
    else if (world.grabId !== null && id === world.grabId) behavior.drag?.(x, y);
    else behavior.point(x, y);
  }

  function press(x, y, now, id) {
    if (hypot(x - toy.x, y - toy.y) < 42) {
      behavior.selectMode('tennis');
      world.dragId = id;
      toy.dragTrail = [{x: toy.x, y: toy.y, t: now}];
      move(x, y, now, id);
      return true;
    }
    if (canGrabPet(x, y)) {
      world.grabId = id;
      behavior.grab?.(x, y);
      rawCursor.x = x; rawCursor.y = y; lastPointTime = now;
      return true;
    }
    behavior.selectMode('follow');
    move(x, y, now, id);
    world.ripple = {x, y, t: world.simTime};
    const p = world.pointer;
    if (p && hypot(actor.x - p.x, actor.y - p.y) < 64 * world.scale) behavior.selectMode(animal.tap);
    return false;
  }

  function release(now, id = world.dragId ?? world.grabId) {
    if (id !== null && id === world.grabId) {
      world.grabId = null;
      behavior.drop?.();
      return;
    }
    if (id === null || id !== world.dragId) return;
    world.dragId = null;
    throwBall(toy, now);
  }

  function advance(dt) {
    world.simTime += dt;
    updateBall(toy, world, dt);
    behavior.update(dt);
    pose = behavior.evaluate(dt);
  }

  function switchAnimal(entry) {
    if (entry === animal) return;
    if (!animals.includes(entry)) throw Error('Unknown animal');
    // A coat change keeps the exact live player (including contact and phase).
    if (entry.createBehavior !== animal.createBehavior) {
      const {x, y, yaw} = actor;
      world.dragId = null;
      world.grabId = null;
      toy.dragTrail = [];
      world.pointer = null;
      rawCursor.speed = 0;
      behavior = entry.createBehavior(entry, world, random);
      actor = Object.assign(behavior.actor, {x, y, yaw});
      pose = behavior.evaluate(0);
    } else {
      behavior.setPersonality?.(entry.personality);
    }
    animal = entry;
  }

  return {
    world, get actor() { return actor; }, get cat() { return actor; },
    get animal() { return animal; }, get pose() { return pose; },
    resize, advance, move, press, release, switchAnimal, canGrabPet, inPetHover,
    selectMode: id => behavior.selectMode(id),
    setPersonality: p => behavior.setPersonality?.(p)
  };
}

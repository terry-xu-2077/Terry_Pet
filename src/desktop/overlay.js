import {clamp} from '../engine/math.js';
import {createPet} from './pet-instance.js';
import {createPetMenu, createBallMenu} from './menu.js';
import {ballTypeKey, readDesktopBall, readPetBehavior, readRoster, rosterKey, writeDesktopBall, writePetBehavior} from './profile.js';
import {drawDesktopYarn, drawScreenToy, interpolateScreenToy, updateScreenTexture} from './toy-render.js';

const MAX_PETS = 6;
const {invoke} = window.__TAURI__.core;
const canvas = document.getElementById('pet');
document.body.classList.add('overlay');
const sprites = new Map();
const texture = document.createElement('canvas');
let screenProp;
let scanPending = false;
let redraw = true;
const statusLine = document.getElementById('petStatus');
const pets = new Map();
const points = new Map();
const grabbers = new Map();
let statusTimer;
let frame;
let origin = {x: 0, y: 0};
let dpr = 1;
let lastTime = 0;
let menuSlot = null;
let yarnState = null;
let yarnPointer = null;
let lastYarnSent = 0;
let ballSpec = readDesktopBall();

const host = {
  invoke,
  async scanCircle(request) {
    if (screenProp || scanPending) return null;
    scanPending = true;
    try {
      return await invoke('find_screen_circle', {request});
    } finally {
      scanPending = false;
    }
  },
  paintCircle(slot, visual) {
    if (screenProp && screenProp.slot !== slot) return false;
    if (!visual) {
      screenProp = null;
      redraw = true;
      return true;
    }
    const now = performance.now();
    const from = !visual.texture && screenProp ? screenToyAt(now) : null;
    if (visual.texture) updateScreenTexture(texture, visual);
    if (!from && !visual.texture) return false;
    screenProp = {slot, visual, from, receivedAt: now,
      tweenMs: from ? clamp(now - screenProp.receivedAt, 16, 42) : 0};
    return true;
  },
  status(text, slot) {
    const pet = pets.get(slot);
    if (!pet) return;
    const display = displayAt(pet.actor.x, pet.actor.y);
    statusLine.style.left = `${((display.workLeft + display.workRight) / 2 - origin.x) / dpr}px`;
    statusLine.style.top = `${(display.workBottom - origin.y) / dpr - 10}px`;
    statusLine.textContent = text;
    statusLine.hidden = false;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { statusLine.hidden = true; }, 1800);
  },
  releaseCapture(id) {
    grabbers.delete(id);
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
};

const menu = createPetMenu({
  quit: () => invoke('quit_desktop').catch(console.error),
  configure: () => invoke('open_settings', {slot: menuSlot ?? 0}).catch(console.error),
  scan: enabled => {
    menu.close();
    for (const pet of pets.values()) pet.screenToy.setEnabled(enabled, pet.slot === menuSlot);
  },
  getBehavior: () => readPetBehavior(),
  setBehavior: next => {
    const mode = writePetBehavior(next);
    for (const pet of pets.values()) pet.setBehaviorMode(mode);
  },
  onUnmute: () => pets.get(menuSlot ?? 0)?.playVoice()
});

const ballMenu = createBallMenu({
  getBall: () => ballSpec,
  setBall: next => {
    ballSpec = writeDesktopBall(next);
    for (const pet of pets.values()) pet.setBallSpec?.(ballSpec);
    redraw = true;
  }
});

function displayAt(x, y) {
  let nearest, best = Infinity;
  for (const display of frame.displays) {
    const dx = x - clamp(x, display.left, display.right - 1);
    const dy = y - clamp(y, display.top, display.bottom - 1);
    const distance = dx * dx + dy * dy;
    if (distance < best) {
      nearest = display;
      best = distance;
    }
  }
  return nearest;
}

function syncRoster() {
  const count = clamp(readRoster().enabled.length, 1, MAX_PETS);
  for (let slot = 0; slot < count; slot++) {
    if (pets.has(slot)) continue;
    const pet = createPet(host, slot);
    pet.init(frame);
    pets.set(slot, pet);
  }
  for (const [slot, pet] of [...pets]) {
    if (slot < count) continue;
    pet.releaseGrab();
    pet.screenToy.clear();
    sprites.get(slot)?.canvas.remove();
    sprites.delete(slot);
    if (menuSlot === slot) menu.close();
    pets.delete(slot);
    points.delete(slot);
  }
  redraw = true;
}

function frameFor(pet) {
  const peers = [];
  for (const [slot, point] of points) if (slot !== pet.slot && pets.has(slot)) peers.push({slot, ...point});
  return {...frame, peers, yarn_motion: pet.primary ? null : yarnState};
}

const hitsYarn = (x, y) => {
  const primary = pets.get(0);
  if (!primary || primary.yarnIsCarried()) return false;
  const {x: cx, y: cy, rx, ry} = primary.yarnHitArea();
  return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
};

const physical = event => ({x: origin.x + event.clientX * dpr, y: origin.y + event.clientY * dpr});
const frontToBack = () => [...pets.values()].sort((a, b) => b.actor.y - a.actor.y);

canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !frame?.visible || frame.paused) return;
  const {x, y} = physical(event);
  for (const pet of frontToBack()) {
    if (!pet.pointerDown(x, y, event.pointerId)) continue;
    event.preventDefault();
    grabbers.set(event.pointerId, pet);
    canvas.setPointerCapture(event.pointerId);
    return;
  }
  const primary = pets.get(0);
  if (primary && yarnPointer === null && hitsYarn(x, y)) {
    event.preventDefault();
    yarnPointer = event.pointerId;
    canvas.setPointerCapture(yarnPointer);
    primary.handleYarnEvent({phase: 'start', x, y});
  }
});

function finishPointer(event, phase) {
  grabbers.get(event.pointerId)?.releaseGrab();
  if (event.pointerId !== yarnPointer) return;
  yarnPointer = null;
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  const {x, y} = physical(event);
  pets.get(0)?.handleYarnEvent({phase, x, y});
}

canvas.addEventListener('pointerup', event => {
  if (event.button === 2) {
    if (!frame?.visible || grabbers.size) return;
    const {x, y} = physical(event);
    const boundsFor = display => ({
      left: Math.max(0, (display.workLeft - origin.x) / dpr),
      top: Math.max(0, (display.workTop - origin.y) / dpr),
      right: Math.min(canvas.clientWidth, (display.workRight - origin.x) / dpr),
      bottom: Math.min(canvas.clientHeight, (display.workBottom - origin.y) / dpr)
    });
    for (const pet of frontToBack()) {
      if (!pet.contextAt(x, y)) continue;
      ballMenu.close();
      menuSlot = pet.slot;
      menu.open(event.clientX, event.clientY, boundsFor(displayAt(x, y)));
      return;
    }
    if (hitsYarn(x, y)) {
      menu.close();
      ballMenu.open(event.clientX, event.clientY, boundsFor(displayAt(x, y)));
      return;
    }
    return;
  }
  finishPointer(event, 'release');
});
for (const type of ['pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, event => finishPointer(event, 'cancel'));
}
canvas.addEventListener('pointermove', event => {
  if ((event.buttons & 1) === 0) grabbers.get(event.pointerId)?.releaseGrab();
});

window.addEventListener('storage', event => {
  if (!frame?.ready) return;
  if (event.key === rosterKey) syncRoster();
  if (event.key === ballTypeKey) ballSpec = readDesktopBall();
  for (const pet of pets.values()) pet.onStorage(event);
  redraw = true;
});

function screenToyAt(now) {
  const {from, visual, receivedAt, tweenMs} = screenProp;
  return interpolateScreenToy(from, visual, now, receivedAt, tweenMs);
}

function renderSprite(key, {x, y, w, h}, layer, draw, {revision, now, interval = 0} = {}) {
  let sprite = sprites.get(key);
  if (!sprite) {
    const element = document.createElement('canvas');
    element.className = 'desktop-sprite';
    element.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(element, statusLine);
    sprite = {canvas: element, ctx: element.getContext('2d')};
    sprites.set(key, sprite);
  }
  const {canvas: element, ctx} = sprite;
  // Snap the origin once in physical pixels, including on mixed-DPI desktops.
  const left = Math.floor(x * dpr), top = Math.floor(y * dpr);
  const width = Math.ceil(w * dpr) + 2, height = Math.ceil(h * dpr) + 2;
  const moved = sprite.left !== left || sprite.top !== top || sprite.dpr !== dpr;
  const resized = element.width !== width || element.height !== height || sprite.dpr !== dpr;
  if (moved) {
    element.style.transform = `translate(${left / dpr}px, ${top / dpr}px)`;
    Object.assign(sprite, {left, top, dpr});
  }
  if (resized) {
    element.width = width;
    element.height = height;
    element.style.width = `${width / dpr}px`;
    element.style.height = `${height / dpr}px`;
  }
  if (sprite.layer !== layer) {
    element.style.zIndex = layer;
    sprite.layer = layer;
  }
  const revealed = element.hidden;
  element.hidden = false;
  if (!resized && !revealed) {
    if (revision !== undefined && revision === sprite.revision) return;
    if (!moved && !redraw && interval && now - sprite.drawnAt < interval) return;
  }
  sprite.revision = revision;
  sprite.drawnAt = now;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.setTransform(dpr, 0, 0, dpr, -left, -top);
  ctx.save();
  try {
    draw(ctx);
  } finally {
    ctx.restore();
  }
}

function render(now) {
  if (!frame.visible) return;
  const ordered = [...pets.values()].sort((a, b) => a.actor.y - b.actor.y);
  let layer = 1;
  const hide = key => {
    const sprite = sprites.get(key);
    if (sprite) sprite.canvas.hidden = true;
  };
  if (screenProp) {
    const visual = screenToyAt(now);
    const x = (visual.x - origin.x) / dpr, y = (visual.y - origin.y) / dpr;
    const size = Math.max(152, Math.ceil(visual.radius / dpr * 6 + 48));
    renderSprite('circle', {x: x - size / 2, y: y - size / 2, w: size, h: size}, layer++,
      ctx => drawScreenToy(ctx, x, y, visual, texture, dpr));
  } else hide('circle');
  if (yarnState && !yarnState.hidden) {
    const k = displayAt(yarnState.x, yarnState.y).scale / dpr;
    const x = (yarnState.x - origin.x) / dpr, y = (yarnState.y - origin.y) / dpr;
    const held = yarnPointer !== null;
    renderSprite('yarn', {x: x - 30 * k, y: y - 30 * k, w: 60 * k, h: 60 * k}, layer++,
      ctx => drawDesktopYarn(ctx, x, y, k, yarnState.spin, held, ballSpec),
      {revision: `${x},${y},${k},${yarnState.spin},${held},${ballSpec.ballType},${ballSpec.colorIdx}`});
  } else hide('yarn');
  for (const pet of ordered) {
    if (!pet.canRender()) {
      hide(pet.slot);
      continue;
    }
    const area = pet.region(origin.x, origin.y, dpr);
    renderSprite(pet.slot, area, layer++, ctx => pet.render(ctx, origin.x, origin.y, dpr),
      {now, interval: pet.renderInterval()});
  }
}

async function tick(now) {
  const dt = Math.min((now - (lastTime || now)) / 1000, 0.04);
  lastTime = now;
  const scale = window.devicePixelRatio || 1;
  if (scale !== dpr) redraw = true;
  dpr = scale;
  const active = frame.visible && !frame.paused;
  const ordered = [...pets.values()].sort((a, b) => a.slot - b.slot);
  for (const pet of ordered) {
    pet.update(frameFor(pet), dt, menu.visible && menuSlot === pet.slot);
    if (pet.primary) yarnState = pet.yarnMotion();
    const point = pet.petPoint();
    if (point) points.set(pet.slot, point);
    else points.delete(pet.slot);
  }
  if (!active && yarnPointer !== null) finishPointer({pointerId: yarnPointer, clientX: 0, clientY: 0}, 'cancel');
  const sampling = ordered.map(pet => pet.wantsForeground(now)).some(Boolean);
  const primary = pets.get(0);
  const sendYarn = primary && frame.visible && now - lastYarnSent > 200;
  if (sendYarn) lastYarnSent = now;
  const activeMenuBounds = menu.visible ? menu.screenBounds(origin, dpr)
    : ballMenu.visible ? ballMenu.screenBounds(origin, dpr) : null;
  frame = await invoke('overlay_frame', {
    pets: ordered.map(pet => ({...pet.areas(), point: points.get(pet.slot) ?? null})),
    yarn: sendYarn ? {...yarnState, play: null} : null,
    yarnArea: primary && active && !primary.yarnIsCarried() ? primary.yarnHitArea() : null,
    menuBounds: activeMenuBounds,
    dragging: grabbers.size > 0 || yarnPointer !== null,
    sampleForeground: sampling
  });
  if (origin.x !== frame.overlay.left || origin.y !== frame.overlay.top) redraw = true;
  origin = {x: frame.overlay.left, y: frame.overlay.top};
  if (sampling) for (const pet of ordered) pet.receiveForeground(frame);
  if (menu.visible && (!frame.visible || frame.dismiss_menu)) menu.close();
  if (ballMenu.visible && (!frame.visible || frame.dismiss_menu)) ballMenu.close();
  canvas.classList.toggle('configurable', Boolean(frame.configurable));
  canvas.classList.toggle('grabbable', Boolean(frame.grabbable || frame.over_yarn));
  canvas.classList.toggle('grabbing', grabbers.size > 0 || yarnPointer !== null);
  if (frame.visible && (!frame.paused || redraw)) {
    render(now);
    redraw = false;
  }
}

function schedule() {
  const next = now => tick(now).catch(console.error).finally(schedule);
  if (frame.paused || !frame.visible) setTimeout(() => next(performance.now()), 125);
  else requestAnimationFrame(next);
}

async function start() {
  const probe = {pets: [], yarn: null, yarnArea: null, menuBounds: null, dragging: false, sampleForeground: false};
  do {
    frame = await invoke('overlay_frame', probe);
    if (!frame.ready) await new Promise(resolve => setTimeout(resolve, 30));
  } while (!frame.ready);
  origin = {x: frame.overlay.left, y: frame.overlay.top};
  dpr = window.devicePixelRatio || 1;
  syncRoster();
  yarnState = pets.get(0).yarnMotion();
  frame = await invoke('overlay_frame', {...probe, yarn: {...yarnState, play: null}});
  origin = {x: frame.overlay.left, y: frame.overlay.top};
  frame.visible = true;
  for (const pet of pets.values()) pet.update(frameFor(pet), 0, true);
  render(performance.now());
  await invoke('show_pet');
  schedule();
}

start().catch(console.error);

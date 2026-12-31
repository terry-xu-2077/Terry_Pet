import {createPetMenu} from './menu.js';
import {createPet} from './pet-instance.js';
import {TAU} from '../engine/math.js';

const {invoke} = window.__TAURI__.core;
const canvas = document.getElementById('pet');
const ctx = canvas.getContext('2d');
const status = document.getElementById('petStatus');
let statusTimer;
const label = window.__TAURI__.webviewWindow.getCurrentWebviewWindow().label;
const slot = Number(label.replace('pet-slot-', '')) || 0;
const primary = slot === 0;
let frame, lastPosition, lastYarnPosition;
let lastYarnSync = 0, lastTime = 0;
let rosterSync = Promise.resolve();
const pet = createPet({
  scanCircle: request => invoke('find_screen_circle', {request}),
  paintCircle: (_, visual) => invoke('paint_screen_prop', {visual}),
  status(text) {
    status.textContent = text;
    status.hidden = false;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { status.hidden = true; }, 1800);
  },
  syncCount(count) {
    rosterSync = rosterSync.then(() => invoke('sync_pets', {count})).catch(console.error);
  },
  releaseCapture(id) {
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    syncCursor();
  }
}, slot);
const petMenu = createPetMenu({
  quit: async () => {
    pet.saveSessionState?.();
    await window.terryPetStorage?.flush().catch(console.error);
    invoke('quit_desktop').catch(console.error);
  },
  configure: () => invoke('open_settings').catch(console.error),
  scan: enabled => pet.screenToy.setEnabled(enabled),
  getBehavior: () => pet.getBehaviorMode(),
  setBehavior: next => pet.setBehaviorMode(next),
  onUnmute: pet.playVoice
});
function view() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  return {width, height, x: width * 0.5, y: height * 0.69, dpr: window.devicePixelRatio || 1};
}

function windowPosition() {
  const {actor} = pet;
  const {x, y, dpr} = view();
  const next = {x: Math.round(actor.x - x * dpr), y: Math.round(actor.y - y * dpr)};
  if (lastPosition?.x === next.x && lastPosition?.y === next.y) return null;
  lastPosition = next;
  return next;
}

function yarnPosition() {
  const now = performance.now();
  const next = pet.yarnMotion();
  next.spin = Math.round((next.spin % TAU) * 1000) / 1000;
  const unchanged = Object.keys(next).every(key => lastYarnPosition?.[key] === next[key]);
  // WebView2 can settle on a new native size after showing or crossing a DPI boundary.
  if (unchanged && now - lastYarnSync < 250) return null;
  lastYarnPosition = next;
  lastYarnSync = now;
  return next;
}

function syncCursor() {
  canvas.classList.toggle('configurable', Boolean(frame?.configurable));
  canvas.classList.toggle('grabbable', Boolean(frame?.grabbable));
  canvas.classList.toggle('grabbing', pet.grabId !== null);
}

function pointerPosition(event) {
  const dpr = view().dpr;
  return {x: lastPosition.x + event.clientX * dpr, y: lastPosition.y + event.clientY * dpr};
}

canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !lastPosition) return;
  const {x, y} = pointerPosition(event);
  const action = pet.pointerDown(x, y, event.pointerId, event.timeStamp);
  if (!action) return;
  event.preventDefault();
  if (action === 'spit') return;
  canvas.setPointerCapture(event.pointerId);
  syncCursor();
});

for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, event => {
    if (event.pointerId !== pet.grabId) return;
    if (type === 'pointerup') {
      const {x, y} = pointerPosition(event);
      pet.releaseGrab(x, y, event.timeStamp);
    } else pet.releaseGrab();
  });
}
canvas.addEventListener('pointermove', event => {
  if (event.pointerId !== pet.grabId) return;
  if ((event.buttons & 1) === 0) pet.releaseGrab();
  else {
    const {x, y} = pointerPosition(event);
    pet.pointerDrag(x, y, event.timeStamp);
  }
});
canvas.addEventListener('pointerup', event => {
  if (event.button !== 2 || !lastPosition) return;
  const {x, y} = pointerPosition(event);
  if (pet.contextAt(x, y)) {
    const display = pet.nearestDisplay(x, y);
    const {width, height, dpr} = view();
    petMenu.open(event.clientX, event.clientY, {
      left: Math.max(0, (display.workLeft - lastPosition.x) / dpr),
      top: Math.max(0, (display.workTop - lastPosition.y) / dpr),
      right: Math.min(width, (display.workRight - lastPosition.x) / dpr),
      bottom: Math.min(height, (display.workBottom - lastPosition.y) / dpr)
    });
  }
});

function render() {
  const {width, height, x, y, dpr} = view();
  const w = Math.round(width * dpr), h = Math.round(height * dpr);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  pet.render(ctx, pet.actor.x - x * dpr, pet.actor.y - y * dpr, dpr);
}

async function tick(now) {
  const dt = Math.min((now - (lastTime || now)) / 1000, 0.04);
  lastTime = now;
  const active = frame.visible && !frame.paused;
  pet.update(frame, dt, petMenu.visible);
  const sampleForeground = pet.wantsForeground(now);
  const {grab, context} = pet.areas();
  frame = await invoke('desktop_frame', {
    position: active && !petMenu.visible ? windowPosition() : null,
    menuBounds: lastPosition ? petMenu.screenBounds(lastPosition, view().dpr) : null,
    yarn: primary && frame.visible ? yarnPosition() : null,
    yarnArea: primary && active && !pet.yarnIsCarried() ? pet.yarnHitArea() : null,
    petPoint: pet.petPoint(), grabArea: grab, contextArea: context,
    dragging: pet.grabId !== null,
    sampleForeground
  });
  if (sampleForeground) pet.receiveForeground(frame);
  if (petMenu.visible && lastPosition) {
    const {width, height, dpr} = view();
    const x = (frame.cursor_x - lastPosition.x) / dpr;
    const y = (frame.cursor_y - lastPosition.y) / dpr;
    if (!frame.visible || frame.dismiss_menu || x < 0 || y < 0 || x >= width || y >= height) petMenu.close();
  }
  for (const event of frame.yarn_events) pet.handleYarnEvent(event);
  if (!frame.visible || frame.paused) pet.releaseGrab();
  syncCursor();
  if (frame.visible && (active || canvas.width !== Math.round(canvas.clientWidth * devicePixelRatio))) render();
  if (frame.paused || !frame.visible) setTimeout(() => requestAnimationFrame(tick), 125);
  else requestAnimationFrame(tick);
}

async function start() {
  do {
    frame = await invoke('desktop_frame', {position: null});
    if (!frame.ready) await new Promise(resolve => setTimeout(resolve, 30));
  } while (!frame.ready);
  pet.init(frame);
  await invoke('desktop_frame', {position: windowPosition(), yarn: primary ? yarnPosition() : null});
  render();
  await invoke('show_pet');
  frame.visible = true;
  lastYarnPosition = null;
  requestAnimationFrame(tick);
}

window.addEventListener('storage', event => {
  pet.onStorage(event);
  if (frame?.visible) render();
});

window.addEventListener('beforeunload', () => pet.saveSessionState?.());
window.addEventListener('pagehide', () => pet.saveSessionState?.());
start().catch(console.error);

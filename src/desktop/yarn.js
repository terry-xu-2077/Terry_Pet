import {clamp} from '../engine/math.js';
import {ballTypeKey, readDesktopBall} from './profile.js';
import {drawDesktopYarn, drawScreenToy, interpolateScreenToy, updateScreenTexture} from './toy-render.js';

const canvas = document.getElementById('yarn');
const ctx = canvas.getContext('2d');
const {invoke} = window.__TAURI__.core;
const screenProp = window.__TAURI__.webviewWindow.getCurrentWebviewWindow().label === 'screen-prop';
const texture = document.createElement('canvas');
if (screenProp) canvas.classList.add('screen-prop');
let visual;
let snapshot, from, receivedAt, tweenMs;
let propRaf = 0;
let spin = 0;
let hidden = false;
let pointerId = null;
let ballSpec = readDesktopBall();

function render() {
  const dpr = window.devicePixelRatio || 1;
  if (screenProp && !visual) return;
  const spriteSize = screenProp ? Math.max(152, Math.ceil(visual.radius / dpr * 6 + 48)) : 0;
  const w = screenProp ? spriteSize : canvas.clientWidth;
  const h = screenProp ? spriteSize : canvas.clientHeight;
  const pixelW = Math.round(w * dpr), pixelH = Math.round(h * dpr);
  if (canvas.width !== pixelW) canvas.width = pixelW;
  if (canvas.height !== pixelH) canvas.height = pixelH;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (screenProp) {
    const [left, top] = visual.origin;
    canvas.style.width = canvas.style.height = spriteSize + 'px';
    const x = (visual.x - left) / dpr - w / 2;
    const y = (visual.y - top) / dpr - h / 2;
    canvas.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
    drawScreenToy(ctx, w / 2, h / 2, visual, texture, dpr);
  } else if (!hidden) {
    drawDesktopYarn(ctx, w / 2, h / 2, 1, spin, pointerId !== null, ballSpec);
  }
}

function finish(phase) {
  const id = pointerId;
  if (id === null) return;
  pointerId = null;
  if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  canvas.classList.remove('grabbing');
  render();
  invoke('yarn_pointer', {phase}).catch(console.error);
}

canvas.addEventListener('pointerdown', event => {
  const x = event.clientX - canvas.clientWidth / 2;
  const y = event.clientY - canvas.clientHeight / 2;
  if (event.button !== 0 || hidden || pointerId !== null || Math.hypot(x, y) > 18) return;
  event.preventDefault();
  const id = event.pointerId;
  pointerId = id;
  canvas.setPointerCapture(id);
  canvas.classList.add('grabbing');
  render();
  invoke('yarn_pointer', {phase: 'start'}).then(accepted => {
    if (!accepted && pointerId === id) finish('cancel');
  }).catch(error => {
    if (pointerId === id) finish('cancel');
    console.error(error);
  });
});

canvas.addEventListener('pointerup', event => {
  if (event.pointerId === pointerId) finish('release');
});
for (const type of ['pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, event => {
    if (event.pointerId === pointerId) finish('cancel');
  });
}
canvas.addEventListener('contextmenu', event => event.preventDefault());

window.addEventListener('resize', render);
window.addEventListener('storage', event => {
  if (event.key === ballTypeKey) {
    ballSpec = readDesktopBall();
    render();
  }
});
function propAt(now) {
  return interpolateScreenToy(from, snapshot, now, receivedAt, tweenMs);
}

function renderProp(now) {
  visual = propAt(now);
  render();
  propRaf = now - receivedAt < tweenMs ? requestAnimationFrame(renderProp) : 0;
}

window.__TAURI__.event.listen(screenProp ? 'desk-screen-prop' : 'desk-yarn-visual', ({payload}) => {
  if (screenProp) {
    const now = performance.now();
    if (payload.texture) updateScreenTexture(texture, payload);
    from = payload.texture ? null : propAt(now);
    tweenMs = from ? clamp(now - receivedAt, 16, 42) : 0;
    receivedAt = now;
    snapshot = payload;
    if (payload.texture) {
      if (propRaf) cancelAnimationFrame(propRaf);
      renderProp(now);
    } else if (!propRaf) {
      propRaf = requestAnimationFrame(renderProp);
    }
    return;
  }
  ({spin, hidden} = payload);
  render();
}).catch(console.error);
render();

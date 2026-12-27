import {drawYarnBall} from '../lan/balls.js';
import {clamp, mix} from '../engine/math.js';
import {screenToyCracks} from './screen-toy.js';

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
    const radius = visual.radius / dpr;
    const lift = visual.lift / dpr;
    ctx.save();
    ctx.globalAlpha = visual.opacity;
    ctx.translate(w / 2, h / 2);
    ctx.save();
    ctx.translate(radius * 0.34, radius * 0.76);
    ctx.scale(radius * 1.35, radius * 0.43);
    const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    shadow.addColorStop(0, 'rgba(37,28,30,0.43)');
    shadow.addColorStop(1, 'rgba(37,28,30,0)');
    ctx.globalAlpha *= 1 - Math.min(0.55, lift / 32);
    ctx.fillStyle = shadow;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    ctx.translate(0, -lift);
    if (visual.break_progress !== null && visual.break_progress !== undefined) {
      const t = visual.break_progress;
      const spread = radius * (0.20 + 1.18 * t);
      ctx.globalAlpha *= (1 - t) ** 0.8;
      for (let slice = 0; slice < 6; slice++) {
        const start = visual.angle + slice * Math.PI / 3;
        const end = start + Math.PI / 3;
        const away = (start + end) / 2;
        ctx.save();
        ctx.translate(Math.cos(away) * spread, Math.sin(away) * spread + t * t * radius * 0.9);
        ctx.rotate((slice % 2 ? -1 : 1) * t * 0.52);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, radius, start + 0.05, end - 0.05);
        ctx.closePath();
        ctx.clip();
        ctx.rotate(visual.angle);
        ctx.drawImage(texture, -radius, -radius, radius * 2, radius * 2);
        ctx.restore();
      }
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.save();
    ctx.rotate(visual.angle);
    ctx.drawImage(texture, -radius, -radius, radius * 2, radius * 2);
    ctx.restore();
    const shade = ctx.createRadialGradient(-radius * 0.42, -radius * 0.45, radius * 0.12,
      radius * 0.16, radius * 0.20, radius * 1.30);
    shade.addColorStop(0, 'rgba(255,249,234,0.47)');
    shade.addColorStop(0.47, 'rgba(255,249,234,0.03)');
    shade.addColorStop(0.77, 'rgba(36,27,34,0.31)');
    shade.addColorStop(1, 'rgba(28,22,27,0.72)');
    ctx.fillStyle = shade;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.lineWidth = Math.max(1.1, radius * 0.12);
    ctx.strokeStyle = 'rgba(27,20,25,0.65)';
    ctx.stroke();
    const cracks = screenToyCracks(visual.health, visual.max_health);
    if (cracks > 0) {
      ctx.save();
      ctx.rotate(visual.angle + 0.48);
      ctx.strokeStyle = 'rgba(38,28,35,0.74)';
      ctx.lineWidth = Math.max(0.9, radius * 0.058);
      for (let i = 0; i < cracks; i++) {
        ctx.rotate(1.82);
        ctx.beginPath();
        ctx.moveTo(-radius, -radius * 0.10);
        ctx.lineTo(-radius * 0.63, -radius * 0.26);
        ctx.lineTo(-radius * 0.42, -radius * 0.06);
        ctx.lineTo(-radius * 0.14, -radius * 0.17);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
    return;
  }
  if (hidden) return;
  ctx.save();
  ctx.translate(w / 2, h / 2 + 14);
  ctx.scale(17, 6);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, 'rgba(58, 35, 26, 0.32)');
  shadow.addColorStop(1, 'rgba(58, 35, 26, 0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
  drawYarnBall(ctx, w / 2, h / 2 - (pointerId === null ? 0 : 4), 0.72, spin, false);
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
function propAt(now) {
  if (!from) return snapshot;
  const t = clamp((now - receivedAt) / tweenMs);
  return {...snapshot, x:mix(from.x, snapshot.x, t), y:mix(from.y, snapshot.y, t),
    angle:mix(from.angle, snapshot.angle, t), lift:mix(from.lift, snapshot.lift, t),
    opacity:mix(from.opacity, snapshot.opacity, t),
    break_progress: snapshot.break_progress === null ? null : mix(from.break_progress ?? 0, snapshot.break_progress, t)};
}

function renderProp(now) {
  visual = propAt(now);
  render();
  propRaf = now - receivedAt < tweenMs ? requestAnimationFrame(renderProp) : 0;
}

window.__TAURI__.event.listen(screenProp ? 'desk-screen-prop' : 'desk-yarn-visual', ({payload}) => {
  if (screenProp) {
    const now = performance.now();
    if (payload.texture) {
      const side = payload.texture_size;
      const rgb = atob(payload.texture);
      const image = new ImageData(side, side);
      for (let src = 0, dst = 0; src < rgb.length; src += 3, dst += 4) {
        image.data[dst] = rgb.charCodeAt(src);
        image.data[dst + 1] = rgb.charCodeAt(src + 1);
        image.data[dst + 2] = rgb.charCodeAt(src + 2);
        image.data[dst + 3] = 255;
      }
      texture.width = texture.height = side;
      texture.getContext('2d').putImageData(image, 0, 0);
    }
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

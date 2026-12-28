import {drawArenaBall, drawYarnBall} from '../lan/balls.js';
import {clamp, mix} from '../engine/math.js';
import {screenToyCracks} from './screen-toy.js';

export function updateScreenTexture(texture, visual) {
  const side = visual.texture_size;
  const rgb = atob(visual.texture);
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

export function interpolateScreenToy(from, snapshot, now, receivedAt, tweenMs) {
  if (!from) return snapshot;
  const t = clamp((now - receivedAt) / tweenMs);
  return {...snapshot, x:mix(from.x, snapshot.x, t), y:mix(from.y, snapshot.y, t),
    angle:mix(from.angle, snapshot.angle, t), lift:mix(from.lift, snapshot.lift, t),
    opacity:mix(from.opacity, snapshot.opacity, t),
    break_progress: snapshot.break_progress === null ? null : mix(from.break_progress ?? 0, snapshot.break_progress, t)};
}

export function drawScreenToy(ctx, x, y, visual, texture, dpr) {
  const radius = visual.radius / dpr;
  const lift = visual.lift / dpr;
  ctx.save();
  ctx.globalAlpha = visual.opacity;
  ctx.translate(x, y);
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
  shade.addColorStop(0, 'rgba(255,249,234,0.10)');
  shade.addColorStop(0.5, 'rgba(255,249,234,0.0)');
  shade.addColorStop(0.8, 'rgba(36,27,34,0.14)');
  shade.addColorStop(1, 'rgba(28,22,27,0.38)');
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
}

export function drawDesktopBall(ctx, x, y, scale, spin, ball) {
  const ballType = ball?.ballType ?? 'yarn';
  if (ballType === 'yarn') drawYarnBall(ctx, x, y, scale, spin, false);
  else drawArenaBall(ctx, x, y, scale, spin, ballType, ball?.colorIdx ?? 0);
}

export function drawDesktopYarn(ctx, x, y, scale, spin, held, ball) {
  ctx.save();
  ctx.translate(x, y + 14 * scale);
  ctx.scale(17 * scale, 6 * scale);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, 'rgba(58, 35, 26, 0.32)');
  shadow.addColorStop(1, 'rgba(58, 35, 26, 0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
  drawDesktopBall(ctx, x, y - (held ? 4 * scale : 0), 0.72 * scale, spin, ball);
}

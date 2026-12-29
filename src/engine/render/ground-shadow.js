import {TAU} from '../math.js';

export function drawSoftGroundShadow(ctx, x, y, rx, ry, alpha) {
  if (rx < 1 || ry < 1 || alpha <= 0.005) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, `rgba(54, 34, 18, ${alpha.toFixed(3)})`);
  gradient.addColorStop(0.55, `rgba(54, 34, 18, ${(alpha * 0.56).toFixed(3)})`);
  gradient.addColorStop(1, 'rgba(54, 34, 18, 0)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

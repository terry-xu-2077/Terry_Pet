export function drawSoftShadow(ctx, x, y, radiusX, radiusY, opacity = 0.24) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radiusX, radiusY);
  const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  fade.addColorStop(0, `rgba(66, 48, 48, ${opacity})`);
  fade.addColorStop(0.5, `rgba(66, 48, 48, ${opacity * 0.67})`);
  fade.addColorStop(1, 'rgba(66, 48, 48, 0)');
  ctx.fillStyle = fade;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

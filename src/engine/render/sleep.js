import {frac, TAU} from '../math.js';

export function drawSleepEffect(ctx, head, strength, phase, color) {
  if (strength <= 0.04) return;
  ctx.save();
  ctx.fillStyle = color;
  const alpha = ctx.globalAlpha;
  for (let i = 0; i < 3; i++) {
    const t = frac(phase + i / 3);
    ctx.globalAlpha = alpha * strength * Math.sin(Math.PI * t);
    ctx.font = `700 ${Math.round(10 + 8 * t)}px "Trebuchet MS",sans-serif`;
    ctx.fillText('Z', head.x + 18 + 15 * t + Math.sin(t * TAU) * 2.5, head.y - 18 - 32 * t);
  }
  ctx.restore();
}

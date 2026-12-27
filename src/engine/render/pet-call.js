import {clamp, smoothstep} from '../math.js';

export function drawPetCall(ctx, head, intensity, sound) {
  if (intensity <= 0.04) return;
  ctx.save();
  const pop = 0.88 + 0.12 * smoothstep(0, 0.35, intensity);
  ctx.globalAlpha *= clamp(intensity * 1.15);
  ctx.translate(clamp(head.x + 26, -65, 65), head.y - 38);
  ctx.scale(pop, pop);
  ctx.fillStyle = '#FFFDF9';
  ctx.strokeStyle = '#2E231D';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-24, -12, 48, 24, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2E231D';
  ctx.font = '700 12px "Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(sound, 0, 0);
  ctx.restore();
}

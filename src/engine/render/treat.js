import {clamp, smoothstep, TAU} from '../math.js';

export function drawFoodBubble(ctx, x, y, scale, actor, animal, top, left, right) {
  const elapsed = actor.clipTime;
  const fade = smoothstep(0, 0.2, elapsed) *
    (1 - smoothstep(0, 0.24, elapsed - 2 * animal.clips.beg.duration + 0.24));
  if (fade <= 0) return;
  const side = left < 82 * scale ? 1 : right < 82 * scale ? -1 : Math.sin(actor.yaw) > 0 ? -1 : 1;
  const height = animal.species === '青蛙' ? 65 : 88;
  const offset = Math.min(height + Math.sin(elapsed * 3.4) * 1.7, top / scale - 21);
  const pop = (0.86 + 0.14 * fade) * scale;
  ctx.save();
  ctx.translate(x + side * 54 * scale, y - offset * scale);
  ctx.scale(side * pop, pop);
  ctx.globalAlpha *= fade;
  ctx.fillStyle = '#fffdf7';
  ctx.strokeStyle = '#624331';
  ctx.lineWidth = 1.7;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-8, 16);
  ctx.lineTo(-21, 22);
  ctx.lineTo(-17, 13);
  ctx.bezierCurveTo(-31, 7, -28, -17, -9, -17);
  ctx.lineTo(8, -17);
  ctx.bezierCurveTo(31, -17, 31, 16, 8, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  drawDesktopTreat(ctx, 0, -1, 1);
  ctx.restore();
}

// Cute ceramic pet food bowl placed on the desktop floor; kibble level shrinks as pets eat.
export function drawDesktopTreat(ctx, x, y, scale = 1, remaining = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(72, 46, 24, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 8.5, 18, 6.2, 0, 0, TAU);
  ctx.fill();

  const bodyGrad = ctx.createLinearGradient(-15, -4, 15, 9);
  bodyGrad.addColorStop(0, '#f39b78');
  bodyGrad.addColorStop(1, '#d3724d');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-14.5, -2.5);
  ctx.lineTo(-16.5, 6.2);
  ctx.quadraticCurveTo(0, 11.5, 16.5, 6.2);
  ctx.lineTo(14.5, -2.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#8b4a32';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#fff9ef';
  ctx.beginPath();
  ctx.ellipse(0, -2.5, 14.5, 5.2, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#b46243';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.fillStyle = '#e7d5be';
  ctx.beginPath();
  ctx.ellipse(0, -2.2, 11.8, 3.8, 0, 0, TAU);
  ctx.fill();

  const level = clamp(remaining, 0, 1);
  if (level > 0.04) {
    const pellets = [
      [-6, -2.2, 2.5], [-2, -3.4, 2.7], [3, -3.1, 2.6], [6.5, -1.9, 2.3],
      [-3.5, -1.2, 2.6], [1.2, -1.0, 2.8], [4.8, -0.8, 2.2], [0, -4.6, 2.4]
    ];
    const shown = Math.max(1, Math.ceil(pellets.length * level));
    for (let i = 0; i < shown; i++) {
      const [px, py, r] = pellets[i];
      ctx.fillStyle = i % 2 === 0 ? '#9c6234' : '#b87a44';
      ctx.beginPath();
      ctx.ellipse(px, py + (1 - level) * 1.4, r, r * 0.72, 0, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

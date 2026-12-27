import {DEG, TAU} from '../engine/math.js';

export function swayToDesktopMusic(pose, time, strength) {
  const beat = time * TAU / 1.3;
  pose.head.roll += Math.sin(beat) * 8 * DEG * strength;
  pose.head.pitch += Math.sin(beat * 2 - 0.6) * 3.5 * DEG * strength;
  pose.head.yaw += Math.sin(beat - 0.35) * 4 * DEG * strength;
}

export function drawDesktopMusicNotes(ctx, x, y, scale, time, strength) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  for (let i = 0; i < 2; i++) {
    const phase = (time / 1.95 + i * 0.5) % 1;
    const side = i === 0 ? 1 : -1;
    ctx.save();
    ctx.translate(side * (27 + phase * 14 + Math.sin(phase * TAU) * 3), -43 - phase * 23);
    ctx.rotate(side * (0.12 + phase * 0.18));
    ctx.globalAlpha *= strength * Math.sin(phase * Math.PI);
    ctx.fillStyle = i === 0 ? '#d3abf1' : '#a9d8be';
    ctx.strokeStyle = '#524456';
    ctx.lineWidth = 1.15;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -10);
    ctx.quadraticCurveTo(1, -12, 2.4, -11);
    ctx.lineTo(6, -8.8);
    ctx.quadraticCurveTo(7.1, -7, 5.2, -7.3);
    ctx.lineTo(2.4, -8.4);
    ctx.lineTo(2.4, -0.4);
    ctx.bezierCurveTo(2.4, 4.2, -5.6, 5.4, -5.1, 1.5);
    ctx.quadraticCurveTo(-4.4, -1.2, 0, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

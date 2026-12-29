import {smoothstep} from '../math.js';

// The pursuer stops as soon as its target gains protection. Keep the reaction
// through that particular escape, even when the pursuer is now behind the pet.
export function createChaseSweat() {
  let source = null, start = 0, last = -Infinity;
  return function apply(pose, time, pursuer, escapingFrom, enabled = true) {
    if (!enabled) {
      source = null;
      last = -Infinity;
      return;
    }
    if (pursuer != null || (source != null && source === escapingFrom)) {
      if (time - last > 0.3) start = time;
      source = pursuer ?? source;
      last = time;
    }
    const elapsed = time - start;
    const fade = 1 - smoothstep(0.08, 0.3, time - last);
    if (fade <= 0) {
      source = null;
      return;
    }
    pose.fx.sweat = smoothstep(0, 0.07, elapsed) * fade;
    pose.fx.sweatTime = elapsed;
  };
}

// The same projected head joint works during a run, a turn or a frog's leap.
export function drawChaseSweat(ctx, head, fx) {
  if (!(fx?.sweat > 0) || !head) return;
  for (let i = 0; i < 3; i++) {
    const age = fx.sweatTime - i * 0.14;
    if (age < 0) break;
    const t = (age % 0.64) / 0.45;
    if (t >= 1) continue;
    const side = i === 1 ? -1 : 1;
    const size = (i === 2 ? 0.72 : 1) * (0.8 + 0.2 * smoothstep(0, 0.24, t));
    const x = head.x + side * (17 + 21 * t + (i === 2 ? 6 : 0));
    const y = head.y - (i === 2 ? 16 : 25) - 44 * t + 49 * t * t;
    ctx.save();
    ctx.globalAlpha *= fx.sweat * smoothstep(0, 0.12, t) * (1 - smoothstep(0.58, 1, t));
    ctx.translate(x, y);
    ctx.rotate(side * (0.85 + 1.45 * t));
    ctx.scale(size, size);
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.bezierCurveTo(-1.6, 4, -5, 0.5, -5, -2.5);
    ctx.bezierCurveTo(-5, -9, 5, -9, 5, -2.5);
    ctx.bezierCurveTo(5, 0.5, 1.6, 4, 0, 7);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.4;
    ctx.fillStyle = '#67D7FF';
    ctx.strokeStyle = '#245574';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F2FFFF';
    ctx.beginPath();
    ctx.ellipse(-1.6, -3.4, 1.25, 1.9, 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

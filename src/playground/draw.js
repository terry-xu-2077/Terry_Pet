import { drawTennisBall } from '../toys/tennis-draw.js';
import { TAU } from '../engine/math.js';
const {min} = Math;

export function drawPlayground(ctx, scene, showBones, decorate) {
  const {world, animal, actor, pose: livePose} = scene;
  const {ripple, simTime, scale, toy, dragId} = world;
  if (ripple && simTime - ripple.t < 0.55) {
    const t = (simTime - ripple.t) / 0.55;
    ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = '#80b4de38';
    ctx.strokeStyle = '#6194c0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(ripple.x, ripple.y, 8 + 28 * t, 5 + 18 * t, 0, 0, TAU);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  const bScale = min(1.08, scale * 0.86);
  const liftY = dragId !== null ? 6 * bScale : 0;
  ctx.fillStyle = dragId !== null ? '#67502912' : '#67502922';
  ctx.beginPath();
  ctx.ellipse(toy.x, toy.y + 20 * bScale, 22 * bScale * (dragId !== null ? 0.88 : 1), 5 * bScale, 0, 0, TAU);
  ctx.fill();

  // Depth-sort tennis ball and pet naturally by ground Y
  const ballGroundY = toy.y + 17 * scale;
  if (ballGroundY < actor.y) {
    drawTennisBall(ctx, toy.x, toy.y - liftY, bScale, toy.spin);
    animal.draw(ctx, actor.x, actor.y, scale, livePose, showBones, decorate);
  } else {
    animal.draw(ctx, actor.x, actor.y, scale, livePose, showBones, decorate);
    drawTennisBall(ctx, toy.x, toy.y - liftY, bScale, toy.spin);
  }
}

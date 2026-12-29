import {drawInBox} from './habitat.js';
import { drawTennisBall } from '../toys/tennis-draw.js';
import {drawFoodBubble} from '../engine/render/treat.js';
import { mix, TAU } from '../engine/math.js';
import {carriedBallScale, yarnCarryWeight, yarnInMouth} from '../toys/yarn-play.js';
const {min} = Math;

export function drawPlayground(ctx, scene, showBones, decorate, outlineScale) {
  const {world, animal, actor, pose: livePose} = scene;
  const {ripple, simTime, scale, toy, dragId} = world;
  if (scene.encounter?.hidden) {
    drawInBox(ctx,animal,livePose,scene.encounter,scale,decorate,outlineScale);
    drawTennisBall(ctx,toy.x,toy.y,min(1.08,scale*0.86),toy.spin);
    return;
  }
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

  const drawPet = () => animal.draw(ctx, actor.x, actor.y, scale, livePose, showBones, decorate, 0, outlineScale);
  const bScale = min(1.08, scale * 0.86);
  const carried = yarnCarryWeight(scene.play);
  if (carried !== null) {
    const mouth = yarnInMouth(animal, livePose);
    const bodyScale = scale * animal.bodyScale;
    const ball = () => drawTennisBall(ctx,
      mix(toy.x, actor.x + mouth.x * bodyScale, carried), mix(toy.y, actor.y + mouth.y * bodyScale, carried),
      mix(bScale, scale * carriedBallScale, carried), toy.spin);
    const behindPet = mouth.behind || carried < 0.72;
    if (behindPet) ball();
    drawPet();
    if (!behindPet) ball();
    return;
  }
  const liftY = dragId !== null ? 6 * bScale : 0;
  const sRx = 27 * bScale * (dragId !== null ? 0.86 : 1);
  const sRy = 8.5 * bScale;
  const sAlpha = dragId !== null ? 0.26 : 0.46;
  ctx.save();
  ctx.translate(toy.x - 3 * bScale, toy.y + 20 * bScale);
  ctx.scale(sRx, sRy);
  const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  sg.addColorStop(0, `rgba(54, 34, 18, ${sAlpha})`);
  sg.addColorStop(0.55, `rgba(54, 34, 18, ${sAlpha * 0.56})`);
  sg.addColorStop(1, 'rgba(54, 34, 18, 0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Depth-sort tennis ball and pet naturally by ground Y
  const ballGroundY = toy.y + 17 * scale;
  if (ballGroundY < actor.y) {
    drawTennisBall(ctx, toy.x, toy.y - liftY, bScale, toy.spin);
    drawPet();
  } else {
    drawPet();
    drawTennisBall(ctx, toy.x, toy.y - liftY, bScale, toy.spin);
  }
  if (actor.clip === 'beg') drawFoodBubble(ctx, actor.x, actor.y, scale, actor, animal, actor.y, actor.x, world.width - actor.x);
}

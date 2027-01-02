import {sootFilter,drawFireJet,drawSinged} from './fire.js';
import {drawChaseSweat} from './chase-sweat.js';
import { shadeSurfaceAndOutline } from './lighting.js';
import { MODEL_W, MODEL_H, MODEL_X0, MODEL_Y0, OUTLINE_R_MODEL, getSurface, clearSurface, softenSurface } from './surface.js';
import { getGpuRenderer } from './gpu.js';
import { TAU } from '../math.js';
import {drawBicycle,drawBicycleHandlebar} from './bicycle.js';
const {min, max, floor, ceil, cos} = Math;

function drawSkeletonOverlay(c, rig) {
  const bone = (a, b, col = '#148aa3') => {
    c.strokeStyle = col; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    c.fillStyle = '#ffe56e'; c.strokeStyle = col; c.lineWidth = 1.3;
    c.beginPath(); c.arc(b.x, b.y, 2.6, 0, TAU); c.fill(); c.stroke();
  };
  for (const {id, parent, color, contact, markerOnly} of rig.bones) {
    if (!markerOnly && parent !== 'root') bone(rig.joints[parent], rig.joints[id], color);
    if (contact) {
      const point = rig.joints[id];
      c.fillStyle = rig.pose[contact].y + rig.pose.root.y < 1.5 ? '#2ea86f' : '#e07b42';
      c.beginPath(); c.arc(point.x, point.y, 2.4, 0, TAU); c.fill();
    }
  }
}

// A surface is scratch storage only; a completed draw is copied to the host canvas.
export function drawRig(c, x, y, scale, rig, skin, debug = false, decorate = null, gpuSamples = 0, bodyScale = 1, outlineScale = 1) {
  // Keep the outline width relative to the scene scale when the body is resized.
  const outlineRadius = OUTLINE_R_MODEL * outlineScale / bodyScale;
  scale *= bodyScale;
  const {pose} = rig;
  const rearJet = pose.fx?.jet > 0 && cos(pose.fx.jetYaw ?? pose.root.yaw) < -1e-6;
  if (pose.fx?.size != null) {
    if (pose.fx.size < 0.02) return rig;
    y -= pose.root.y * scale * (1-pose.fx.size)*0.927;
    scale *= pose.fx.size;
  }
  const groundY=y;
  if (pose.fx?.rise) y-=pose.fx.rise*scale*0.927;
  rig.glasses = Boolean(decorate?.glasses);
  const owner = c.canvas.ownerDocument;
  const win = owner.defaultView;
  const dpr = min(win?.devicePixelRatio || 1, 2);
  const isCoarse = Boolean(win?.matchMedia?.('(pointer: coarse)')?.matches);
  // Respect the canvas's actual transform (includes both DPR and camera zoom!)
  const m = c.getTransform ? c.getTransform() : null;
  const ctxScale = m ? Math.hypot(m.a, m.b) : dpr;
  const eff = scale * (ctxScale > 0.01 ? ctxScale : dpr);
  // Shared default for browser scenes and the software fallback. Hosts with one
  // pet can request a denser GPU surface without raising the cost of crowded scenes.
  const samples = isCoarse
    ? (eff < 1.85 ? 1 : 2)
    : (eff < 1.05 ? 1 : 2);
  function drawUnderlay() {
    c.save();
    c.translate(x,groundY);
    c.scale(scale,scale);
    if (pose.fx?.bicycle) drawBicycle(c,pose.root.yaw,pose.fx.bicycle);
    else skin.shadow?.(c,rig,pose);
    c.restore();
  }
  // Default to WebGL2 GPU acceleration when supported; fall back transparently to CPU otherwise
  const gpu = skin.gpuSpec ? getGpuRenderer(owner) : null;
  if (gpu) {
    const rec = gpu.beginRecord();
    skin.build(rec, rig);
    if (decorate) decorate(rec, rig, skin.material);
    drawUnderlay();

    const rect = gpu.render(max(samples, gpuSamples), rig, skin.gpuSpec, decorate?.palette, outlineRadius);
    if (rect) {
      if (rearJet) drawRearJet(c, x, y, scale, rig);
      c.save();
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      if (pose.fx?.soot) sootFilter(c,pose.fx);
      c.drawImage(
        gpu.canvas, rect.sx, rect.sy, rect.sw, rect.sh,
        x + (rect.left - MODEL_X0) * scale,
        y + (rect.top  - MODEL_Y0) * scale,
        (rect.right - rect.left) * scale,
        (rect.bottom - rect.top) * scale
      );
      c.restore();
      c.save();
      c.translate(x, y);
      c.scale(scale, scale);
      drawEffects(c, skin, rig, pose, debug, rearJet);
      c.restore();
      return rig;
    }
  }

  // CPU software-rasterizer fallback (used when WebGL2 is unavailable or in headless/Node tests)
  const s = getSurface(samples, owner, outlineRadius);

  clearSurface(s);
  skin.build(s, rig);
  // Optional attachments share the animal's depth buffer, lighting and outline.
  const material = decorate ? decorate(s, rig, skin.material) : skin.material;
  if (!gpu) drawUnderlay();

  if (rearJet) drawRearJet(c, x, y, scale, rig);
  if (s.xMin <= s.xMax && s.yMin <= s.yMax) {
    softenSurface(s);
    shadeSurfaceAndOutline(s, rig, material);

    const pad = s.kRad + 2;
    const left = max(0, floor((s.xMin - pad) / samples));
    const top  = max(0, floor((s.yMin - pad) / samples));
    const right  = min(MODEL_W, ceil((s.xMax + pad + 1) / samples));
    const bottom = min(MODEL_H, ceil((s.yMax + pad + 1) / samples));
    const sx = left * samples, sy = top * samples;
    const sw = (right - left) * samples, sh = (bottom - top) * samples;

    if (sw > 0 && sh > 0) {
      // Expand dirty clear region to match exact blit rect + bilinear border (eliminates 1px border hairlines!)
      s.dirtyX0 = max(0, sx - 2); s.dirtyX1 = min(s.w - 1, sx + sw + 2);
      s.dirtyY0 = max(0, sy - 2); s.dirtyY1 = min(s.h - 1, sy + sh + 2);
      s.ctx2d.clearRect(s.dirtyX0, s.dirtyY0, s.dirtyX1 - s.dirtyX0 + 1, s.dirtyY1 - s.dirtyY0 + 1);
      s.ctx2d.putImageData(s.imgData, 0, 0, sx, sy, sw, sh);
      c.save();
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      if (pose.fx?.soot) sootFilter(c,pose.fx);
      c.drawImage(
        s.canvas, sx, sy, sw, sh,
        x + (left - MODEL_X0) * scale,
        y + (top  - MODEL_Y0) * scale,
        (right - left) * scale,
        (bottom - top) * scale
      );
      c.restore();
    }
  }

  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  drawEffects(c, skin, rig, pose, debug, rearJet);
  c.restore();
  return rig;
}

function drawRearJet(c, x, y, scale, rig) {
  // The sprite masks the base of the flame when the jet travels away from the camera.
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  drawFireJet(c, rig, rig.pose.fx);
  c.restore();
}

function drawEffects(c, skin, rig, pose, debug, rearJet) {
  if (pose.fx?.bicycle) drawBicycleHandlebar(c,pose.root.yaw,pose.fx.bicycle);
  if (pose.fx?.jet > 0 && !rearJet) drawFireJet(c, rig, pose.fx);
  if (pose.fx?.soot) drawSinged(c, rig, pose.fx);
  skin.effects?.(c, rig, pose);
  drawChaseSweat(c, rig.joints.head, pose.fx);
  if (debug) drawSkeletonOverlay(c, rig);
}

import { shadeSurfaceAndOutline } from './lighting.js';
import { MODEL_W, MODEL_H, MODEL_X0, MODEL_Y0, getSurface, clearSurface, softenSurface } from './surface.js';
import { TAU } from '../math.js';
const {min, max, floor, ceil} = Math;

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
export function drawRig(c, x, y, scale, rig, skin, debug = false, decorate = null) {
  const {pose} = rig;
  const owner = c.canvas.ownerDocument;
  const dpr = min(owner.defaultView?.devicePixelRatio || 1, 2);
  const eff = scale * dpr;
  const samples = eff < 1.05 ? 1 : (eff > 2.25 ? 3 : 2);
  const s = getSurface(samples, owner);

  clearSurface(s);
  skin.build(s, rig);
  // Optional attachments share the animal's depth buffer, lighting and outline.
  const material = decorate ? decorate(s, rig, skin.material) : skin.material;

  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  skin.shadow?.(c, rig, pose);
  c.restore();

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
  skin.effects?.(c, rig, pose);
  if (debug) drawSkeletonOverlay(c, rig);
  c.restore();
  return rig;
}

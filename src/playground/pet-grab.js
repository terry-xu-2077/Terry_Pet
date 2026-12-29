import {frogBodyScale, hamsterBodyScale} from '../animals/body-scale.js';

export function petGrabArea(actor, scale, species) {
  const bodyScale = species === '青蛙' ? frogBodyScale : species === '仓鼠' ? hamsterBodyScale : 1;
  const s = Math.max(0.4, scale) * bodyScale;
  if (species === '青蛙') return {x:actor.x, y:actor.y - (20 + (actor.lift || 0) * 0.927) * s, rx:30*s, ry:24*s};
  if (species === '仓鼠') return {x:actor.x, y:actor.y - (32 + (actor.lift || 0) * 0.927) * s, rx:28*s, ry:26*s};
  const cat = species === '猫';
  const neckY = (cat ? 40 : 34) * s * 0.927;
  const lift = (actor.lift || 0) * s * 0.927;
  return {
    x: actor.x + Math.sin(actor.yaw || 0) * (cat ? 9 : 4) * s,
    y: actor.y - neckY - lift,
    rx: 28 * s,
    ry: 24 * s
  };
}

export function inPetGrabArea(x, y, area) {
  const dx = (x - area.x) / area.rx;
  const dy = (y - area.y) / area.ry;
  return dx * dx + dy * dy <= 1;
}

export function userFacingYaw(actor, cursor, scale) {
  const dx = cursor.x - actor.x;
  if (Math.abs(dx) <= 13 * scale) return 0;
  const centered = Math.sign(dx) * (Math.abs(dx) - 13 * scale);
  const forward = Math.max(76 * scale, cursor.y - actor.y);
  return Math.max(-1.08, Math.min(1.08, Math.atan2(centered, forward)));
}

import {clamp, TAU} from '../engine/math.js';

export const propBoxKey = 'TerryPet.desktop.propbox.v2';
const LEGACY_PROP_BOX_KEY = 'TerryPet.desktop.propbox.v1';

export function readPropBoxState() {
  try {
    const raw = localStorage.getItem(propBoxKey);
    if (raw) {
      const saved = JSON.parse(raw);
      return {
        x: Number.isFinite(saved?.x) ? saved.x : null,
        y: Number.isFinite(saved?.y) ? saved.y : null,
        visible: saved?.visible !== false,
        docked: Boolean(saved?.docked)
      };
    }
    const legacy = JSON.parse(localStorage.getItem(LEGACY_PROP_BOX_KEY));
    return {
      x: Number.isFinite(legacy?.x) ? legacy.x : null,
      y: Number.isFinite(legacy?.y) ? legacy.y : null,
      visible: true,
      docked: false
    };
  } catch {
    return {x: null, y: null, visible: true, docked: false};
  }
}

export function writePropBoxState(state = {}) {
  const next = {
    x: Number.isFinite(state?.x) ? Math.round(state.x) : null,
    y: Number.isFinite(state?.y) ? Math.round(state.y) : null,
    visible: state?.visible !== false,
    docked: Boolean(state?.docked)
  };
  try {
    localStorage.setItem(propBoxKey, JSON.stringify(next));
  } catch {}
  return next;
}

export function defaultPropBoxPosition(display, scale = 1) {
  const padX = 54 * scale;
  const padY = 48 * scale;
  return {
    x: Math.round(display.workRight - padX),
    y: Math.round(display.workBottom - padY)
  };
}

export function clampPropBoxPosition(x, y, display, scale = 1) {
  const padX = 36 * scale;
  const padY = 34 * scale;
  return {
    x: Math.round(clamp(x, display.workLeft + padX, display.workRight - padX)),
    y: Math.round(clamp(y, display.workTop + padY, display.workBottom - padY))
  };
}

// Compute the peeking edge tab position when the box is docked/collapsed.
export function dockedPropBoxPosition(pos, display, scale = 1) {
  const midX = (display.workLeft + display.workRight) * 0.5;
  const onLeft = pos.x < midX;
  const tabY = Math.round(clamp(pos.y, display.workTop + 42 * scale, display.workBottom - 42 * scale));
  return {
    x: Math.round(onLeft ? display.workLeft + 13 * scale : display.workRight - 13 * scale),
    y: tabY,
    side: onLeft ? 'left' : 'right'
  };
}

export function propBoxHitArea(pos, scale = 1, docked = false) {
  if (docked) return {x: pos.x, y: pos.y, rx: 18 * scale, ry: 26 * scale};
  return {x: pos.x, y: pos.y - 3 * scale, rx: 32 * scale, ry: 28 * scale};
}

export function hitsPropBox(px, py, pos, scale = 1, docked = false) {
  if (!pos) return false;
  const {x, y, rx, ry} = propBoxHitArea(pos, scale, docked);
  return ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 <= 1;
}

function traceRoundedPoly(ctx, pts, radius = 4.5) {
  const n = pts.length;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const dx1 = prev[0] - curr[0], dy1 = prev[1] - curr[1];
    const dx2 = next[0] - curr[0], dy2 = next[1] - curr[1];
    const l1 = Math.hypot(dx1, dy1) || 1;
    const l2 = Math.hypot(dx2, dy2) || 1;
    const r = Math.min(radius, l1 * 0.42, l2 * 0.42);
    const p1x = curr[0] + (dx1 / l1) * r, p1y = curr[1] + (dy1 / l1) * r;
    const p2x = curr[0] + (dx2 / l2) * r, p2y = curr[1] + (dy2 / l2) * r;
    if (i === 0) ctx.moveTo(p1x, p1y);
    else ctx.lineTo(p1x, p1y);
    ctx.quadraticCurveTo(curr[0], curr[1], p2x, p2y);
  }
  ctx.closePath();
}

// Compact rounded kraft pull-tab peeking from the screen edge when docked.
export function drawDockedPropBox(ctx, x, y, scale = 1, {side = 'right', dropHighlight = false} = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const dir = side === 'left' ? 1 : -1;

  ctx.fillStyle = dropHighlight ? 'rgba(39, 135, 131, 0.25)' : 'rgba(72, 46, 24, 0.18)';
  ctx.beginPath();
  ctx.roundRect(-12, -21, 24, 44, 10);
  ctx.fill();

  const grad = ctx.createLinearGradient(-11, -20, 11, 20);
  grad.addColorStop(0, '#efd1b0');
  grad.addColorStop(0.55, '#daa87a');
  grad.addColorStop(1, '#c08a5d');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(-11, -20, 22, 40, 9);
  ctx.fill();

  // Mini tape stripe across center
  ctx.fillStyle = '#b48b66';
  ctx.beginPath();
  ctx.roundRect(-10, -4, 20, 8, 2);
  ctx.fill();

  // Soft edge border + chevron arrow
  ctx.strokeStyle = dropHighlight ? '#278783' : 'rgba(122, 82, 48, 0.42)';
  ctx.lineWidth = dropHighlight ? 1.8 : 1.1;
  ctx.beginPath();
  ctx.roundRect(-11, -20, 22, 40, 9);
  ctx.stroke();

  ctx.strokeStyle = '#fff9f0';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-2.5 * dir, -5);
  ctx.lineTo(2.5 * dir, 0);
  ctx.lineTo(-2.5 * dir, 5);
  ctx.stroke();
  ctx.restore();
}

// Plump, soft-beveled 3D matte kraft cardboard box (closed or open-flap state).
export function drawPropBox(ctx, x, y, scale = 1, {open = false, hover = false, dropHighlight = false} = {}) {
  ctx.save();
  ctx.translate(x, y);
  const s = scale * (hover ? 1.04 : 1);
  ctx.scale(s, s);

  // Soft warm ambient floor shadow
  const shadow = ctx.createRadialGradient(0, 19, 3, 0, 19, 31);
  shadow.addColorStop(0, dropHighlight ? 'rgba(39, 135, 131, 0.30)' : 'rgba(72, 46, 24, 0.24)');
  shadow.addColorStop(1, 'rgba(72, 46, 24, 0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(0, 19, dropHighlight ? 32 : 28, dropHighlight ? 12 : 9.5, 0, 0, TAU);
  ctx.fill();

  if (dropHighlight) {
    ctx.strokeStyle = 'rgba(39, 135, 131, 0.78)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.ellipse(0, 18, 32, 12, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const outerHull = [[0, -24], [23.5, -12.5], [23.5, 11.5], [0, 23], [-23.5, 11.5], [-23.5, -12.5]];

  if (open) {
    // Rounded back flaps folded outward behind the rim
    ctx.fillStyle = '#e8c7a3';
    traceRoundedPoly(ctx, [[0, -24], [-23.5, -12.5], [-32, -21.5], [-9, -32.5]], 3.6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 102, 64, 0.45)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.fillStyle = '#d9b186';
    traceRoundedPoly(ctx, [[0, -24], [23.5, -12.5], [32, -21.5], [9, -32.5]], 3.6);
    ctx.fill();
    ctx.stroke();
  }

  // Clip the plump rounded-corner 3D box body so every outer corner is pillowy & smooth
  ctx.save();
  traceRoundedPoly(ctx, outerHull, 5.8);
  ctx.clip();

  if (open) {
    // Warm hollow interior
    const inner = ctx.createLinearGradient(0, -24, 0, -1);
    inner.addColorStop(0, '#5a3d27');
    inner.addColorStop(1, '#8c6442');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.moveTo(0, -24); ctx.lineTo(24, -12.5); ctx.lineTo(0, -1); ctx.lineTo(-24, -12.5);
    ctx.closePath();
    ctx.fill();
  } else {
    // Soft matte clay top face
    const topGrad = ctx.createLinearGradient(-16, -24, 16, -1);
    topGrad.addColorStop(0, '#f6dec4');
    topGrad.addColorStop(0.55, '#eed0ae');
    topGrad.addColorStop(1, '#e3bc91');
    ctx.fillStyle = topGrad;
    ctx.beginPath();
    ctx.moveTo(0, -25); ctx.lineTo(25, -12.5); ctx.lineTo(0, 0); ctx.lineTo(-25, -12.5);
    ctx.closePath();
    ctx.fill();
  }

  // Front-left face (warm sunlit kraft)
  const leftGrad = ctx.createLinearGradient(-24, -12, 2, 23);
  leftGrad.addColorStop(0, '#e3b284');
  leftGrad.addColorStop(0.65, '#d59f70');
  leftGrad.addColorStop(1, '#c89060');
  ctx.fillStyle = leftGrad;
  ctx.beginPath();
  ctx.moveTo(-25, -12.5); ctx.lineTo(0, -1); ctx.lineTo(0, 24); ctx.lineTo(-25, 12.5);
  ctx.closePath();
  ctx.fill();

  // Front-right face (soft deeper warm shadow)
  const rightGrad = ctx.createLinearGradient(0, -1, 24, 18);
  rightGrad.addColorStop(0, '#c68f61');
  rightGrad.addColorStop(0.7, '#b47d50');
  rightGrad.addColorStop(1, '#a56e43');
  ctx.fillStyle = rightGrad;
  ctx.beginPath();
  ctx.moveTo(0, -1); ctx.lineTo(25, -12.5); ctx.lineTo(25, 12.5); ctx.lineTo(0, 24);
  ctx.closePath();
  ctx.fill();

  // Soft beveled 3D clay highlights along the three rounded meeting ridges
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 245, 232, 0.42)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-21, -11.2); ctx.quadraticCurveTo(0, -0.8, 21, -11.2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 242, 224, 0.28)';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(0, 0.5); ctx.lineTo(0, 21);
  ctx.stroke();

  if (!open) {
    // Soft diagonal packing tape across top + smooth rounded bend onto front-left face
    const tapeTop = ctx.createLinearGradient(-12, -16, 15, -16);
    tapeTop.addColorStop(0, '#c59e78');
    tapeTop.addColorStop(1, '#b68e68');
    ctx.fillStyle = tapeTop;
    ctx.beginPath();
    ctx.moveTo(9, -20.2); ctx.lineTo(16, -16.8); ctx.lineTo(-7.2, -5.2); ctx.lineTo(-14.2, -8.6);
    ctx.closePath();
    ctx.fill();

    // Subtle specular bend where tape wraps over the rounded edge
    ctx.strokeStyle = 'rgba(255, 242, 224, 0.38)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-14, -8.5); ctx.lineTo(-7.2, -5.2);
    ctx.stroke();

    ctx.fillStyle = '#ad835e';
    ctx.beginPath();
    ctx.moveTo(-14.2, -8.6);
    ctx.lineTo(-7.2, -5.2);
    ctx.lineTo(-7.2, 3.6);
    ctx.lineTo(-8.9, 2.1);
    ctx.lineTo(-10.7, 3.0);
    ctx.lineTo(-12.4, 1.3);
    ctx.lineTo(-14.2, 2.0);
    ctx.closePath();
    ctx.fill();
  }

  // Tiny shipping stamps on lower-left (arrows + umbrella)
  ctx.save();
  ctx.transform(1, 0.48, 0, 1, -20.2, 2.6);
  ctx.strokeStyle = '#6f4b2f';
  ctx.fillStyle = '#6f4b2f';
  ctx.lineWidth = 0.85;
  ctx.beginPath(); ctx.roundRect(0, 0, 5.2, 5.2, 0.9); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(5.2, 0, 5.2, 5.2, 0.9); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(1.8, 4.1); ctx.lineTo(1.8, 1.2);
  ctx.moveTo(3.4, 4.1); ctx.lineTo(3.4, 1.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(7.8, 2.5, 1.5, Math.PI, 0);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(7.8, 2.5); ctx.lineTo(7.8, 4.3);
  ctx.stroke();
  ctx.restore();

  // Crisp rounded white shipping label on lower-right of front-left face
  ctx.save();
  ctx.transform(1, 0.48, 0, 1, -9.2, 7.2);
  ctx.fillStyle = '#f6f5f2';
  ctx.beginPath();
  ctx.roundRect(0, 0, 7.8, 5.4, 1.2);
  ctx.fill();
  ctx.fillStyle = '#9e7d5f';
  ctx.beginPath(); ctx.roundRect(1.1, 1.1, 4.4, 0.85, 0.4); ctx.fill();
  ctx.beginPath(); ctx.roundRect(1.1, 2.4, 5.4, 0.85, 0.4); ctx.fill();
  ctx.beginPath(); ctx.roundRect(1.1, 3.7, 3.3, 0.85, 0.4); ctx.fill();
  ctx.restore();

  ctx.restore(); // end outerHull clip

  if (open) {
    // Rounded front flaps splayed outward
    ctx.fillStyle = '#ebd0b0';
    traceRoundedPoly(ctx, [[-23.5, -12.5], [0, -1], [-9, 6], [-32, -5.5]], 3.6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 102, 64, 0.45)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.fillStyle = '#d3a276';
    traceRoundedPoly(ctx, [[0, -1], [23.5, -12.5], [32, -5.5], [9, 6]], 3.6);
    ctx.fill();
    ctx.stroke();
  }

  // Soft outer rim contour
  ctx.strokeStyle = 'rgba(122, 82, 48, 0.28)';
  ctx.lineWidth = 1.1;
  traceRoundedPoly(ctx, outerHull, 5.8);
  ctx.stroke();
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

import {clamp, TAU} from '../engine/math.js';

export const propBoxKey = 'TerryPet.desktop.propbox.v1';

export function readPropBoxState() {
  try {
    const saved = JSON.parse(localStorage.getItem(propBoxKey));
    const visible = saved?.visible !== false;
    const x = Number.isFinite(saved?.x) ? saved.x : null;
    const y = Number.isFinite(saved?.y) ? saved.y : null;
    return {x, y, visible};
  } catch {
    return {x: null, y: null, visible: true};
  }
}

export function writePropBoxState(state = {}) {
  const next = {
    x: Number.isFinite(state?.x) ? Math.round(state.x) : null,
    y: Number.isFinite(state?.y) ? Math.round(state.y) : null,
    visible: state?.visible !== false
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

export function propBoxHitArea(pos, scale = 1) {
  return {x: pos.x, y: pos.y - 4 * scale, rx: 32 * scale, ry: 28 * scale};
}

export function hitsPropBox(px, py, pos, scale = 1) {
  if (!pos) return false;
  const {x, y, rx, ry} = propBoxHitArea(pos, scale);
  return ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 <= 1;
}

// Soft rounded isometric 3D kraft cardboard box (closed or open-flap state).
export function drawPropBox(ctx, x, y, scale = 1, {open = false, hover = false, dropHighlight = false} = {}) {
  ctx.save();
  ctx.translate(x, y);
  const s = scale * (hover ? 1.04 : 1);
  ctx.scale(s, s);

  // Soft warm floor shadow
  ctx.fillStyle = dropHighlight ? 'rgba(39, 135, 131, 0.24)' : 'rgba(72, 46, 24, 0.20)';
  ctx.beginPath();
  ctx.ellipse(0, 20, dropHighlight ? 31 : 27, dropHighlight ? 11 : 9, 0, 0, TAU);
  ctx.fill();

  if (dropHighlight) {
    ctx.strokeStyle = 'rgba(39, 135, 131, 0.72)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.ellipse(0, 18, 32, 12, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Isometric box key vertices (front corner at bottom-center)
  // Top diamond: T=(0,-24), L=(-23,-13), F=(0,-2), R=(23,-13)
  // Bottom:      BL=(-23,11), BF=(0,22), BR=(23,11)
  const poly = pts => {
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
  };

  if (open) {
    // Back flaps folded outward behind the rim
    ctx.fillStyle = '#e5c29c';
    poly([[0, -24], [-23, -13], [-32, -22], [-9, -33]]);
    ctx.fill();
    ctx.strokeStyle = '#a87b53';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.fillStyle = '#d7ad82';
    poly([[0, -24], [23, -13], [32, -22], [9, -33]]);
    ctx.fill();
    ctx.stroke();

    // Dark hollow box interior
    const inner = ctx.createLinearGradient(0, -24, 0, -2);
    inner.addColorStop(0, '#5a3d27');
    inner.addColorStop(1, '#8b6342');
    ctx.fillStyle = inner;
    poly([[0, -24], [23, -13], [0, -2], [-23, -13]]);
    ctx.fill();
  } else {
    // Sealed top face with soft warm highlight
    const topGrad = ctx.createLinearGradient(-18, -24, 18, -2);
    topGrad.addColorStop(0, '#f3d9bc');
    topGrad.addColorStop(1, '#e6be94');
    ctx.fillStyle = topGrad;
    poly([[0, -24], [23, -13], [0, -2], [-23, -13]]);
    ctx.fill();
  }

  // Front-left face
  const leftGrad = ctx.createLinearGradient(-23, -13, 0, 22);
  leftGrad.addColorStop(0, '#dfa979');
  leftGrad.addColorStop(1, '#cb9363');
  ctx.fillStyle = leftGrad;
  poly([[-23, -13], [0, -2], [0, 22], [-23, 11]]);
  ctx.fill();

  // Front-right face (deeper shadow)
  const rightGrad = ctx.createLinearGradient(0, -2, 23, 11);
  rightGrad.addColorStop(0, '#c28b5d');
  rightGrad.addColorStop(1, '#ac764a');
  ctx.fillStyle = rightGrad;
  poly([[0, -2], [23, -13], [23, 11], [0, 22]]);
  ctx.fill();

  // Soft edge crease highlight along the front corner
  ctx.strokeStyle = 'rgba(255, 240, 220, 0.32)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -2);
  ctx.lineTo(0, 21.5);
  ctx.stroke();

  if (open) {
    // Front flaps splayed outward
    ctx.fillStyle = '#e8c7a3';
    poly([[-23, -13], [0, -2], [-9, 5], [-32, -6]]);
    ctx.fill();
    ctx.strokeStyle = '#a87b53';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.fillStyle = '#cf9e71';
    poly([[0, -2], [23, -13], [32, -6], [9, 5]]);
    ctx.fill();
    ctx.stroke();
  } else {
    // Diagonal packing tape across top + serrated torn edge hanging on front-left face
    ctx.fillStyle = '#be9670';
    poly([[9, -19.7], [15.5, -16.6], [-7.5, -5.6], [-14, -8.7]]);
    ctx.fill();
    ctx.fillStyle = '#a9805b';
    ctx.beginPath();
    ctx.moveTo(-14, -8.7);
    ctx.lineTo(-7.5, -5.6);
    ctx.lineTo(-7.5, 3.2);
    // Cute zigzag torn tape bottom edge
    ctx.lineTo(-9.1, 1.8);
    ctx.lineTo(-10.7, 2.7);
    ctx.lineTo(-12.3, 0.9);
    ctx.lineTo(-14, 1.5);
    ctx.closePath();
    ctx.fill();
  }

  // Tiny shipping stamps on lower-left (arrows + umbrella)
  ctx.save();
  ctx.transform(1, 0.48, 0, 1, -20.5, 2.5);
  ctx.strokeStyle = '#6f4b2f';
  ctx.fillStyle = '#6f4b2f';
  ctx.lineWidth = 0.85;
  ctx.strokeRect(0, 0, 5.2, 5.2);
  ctx.strokeRect(5.2, 0, 5.2, 5.2);
  // Two tiny up arrows
  ctx.beginPath();
  ctx.moveTo(1.8, 4.1); ctx.lineTo(1.8, 1.2);
  ctx.moveTo(3.4, 4.1); ctx.lineTo(3.4, 1.2);
  ctx.stroke();
  // Tiny umbrella
  ctx.beginPath();
  ctx.arc(7.8, 2.5, 1.5, Math.PI, 0);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(7.8, 2.5); ctx.lineTo(7.8, 4.3);
  ctx.stroke();
  ctx.restore();

  // Small crisp white shipping label on lower-right of front-left face
  ctx.save();
  ctx.transform(1, 0.48, 0, 1, -9.2, 7.2);
  ctx.fillStyle = '#f5f4f0';
  ctx.beginPath();
  ctx.roundRect(0, 0, 7.6, 5.2, 0.9);
  ctx.fill();
  ctx.fillStyle = '#9a7a5c';
  ctx.fillRect(1.1, 1.1, 4.2, 0.8);
  ctx.fillRect(1.1, 2.4, 5.3, 0.8);
  ctx.fillRect(1.1, 3.7, 3.2, 0.8);
  ctx.restore();

  // Gentle outer contour for crisp desktop readability
  ctx.strokeStyle = 'rgba(115, 76, 44, 0.36)';
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  if (!open) {
    poly([[0, -24], [23, -13], [23, 11], [0, 22], [-23, 11], [-23, -13]]);
    ctx.stroke();
  }
  ctx.restore();
}

// Cute ceramic pet food bowl placed on the desktop floor; kibble level shrinks as pets eat.
export function drawDesktopTreat(ctx, x, y, scale = 1, remaining = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Ground shadow
  ctx.fillStyle = 'rgba(72, 46, 24, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 8.5, 18, 6.2, 0, 0, TAU);
  ctx.fill();

  // Bowl body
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

  // Cream inner rim
  ctx.fillStyle = '#fff9ef';
  ctx.beginPath();
  ctx.ellipse(0, -2.5, 14.5, 5.2, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#b46243';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Inner cavity
  ctx.fillStyle = '#e7d5be';
  ctx.beginPath();
  ctx.ellipse(0, -2.2, 11.8, 3.8, 0, 0, TAU);
  ctx.fill();

  // Kibble mound (shrinks smoothly with remaining 0..1)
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

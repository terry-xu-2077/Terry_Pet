import {TAU} from '../engine/math.js';
const {sin, cos, min, max, hypot} = Math;

// Soft weakened outer-only outline for background decor, and clearer ~half-cat-width outer contour for interactive facilities
const OUTLINE = 'rgba(138, 104, 74, 0.36)';
const FAC_OUTLINE = 'rgba(98, 68, 46, 0.72)';
const FAC_WIDTH = 2.9;

// Compute the 4 corner interactive facilities positioned cleanly inside the playground bounds.
export function getFacilities(world) {
  const {width, topY, bottomY, scale} = world;
  const s = max(0.55, min(1.12, scale * 0.92));
  const padX = max(92 * s, min(width * 0.125, 152 * s));
  const topAnchor = topY + 18 * s;
  const botAnchor = bottomY - 16 * s;

  return [
    {
      id: 'catHouse',
      label: '猫屋',
      action: 'hide',
      x: padX + 8 * s,
      y: topAnchor + 6 * s,
      // Approach point outside doorway, and hide point inside the dark cave
      approachX: padX + 18 * s,
      approachY: topAnchor + 46 * s,
      spotX: padX - 6 * s,
      spotY: topAnchor + 36 * s,
      faceYaw: 0.25,
      radius: 68 * s,
      scale: s
    },
    {
      id: 'waterBowl',
      label: '饮水',
      action: 'drink',
      x: width - padX,
      y: topAnchor + 22 * s,
      spotX: width - padX - 34 * s,
      spotY: topAnchor + 26 * s,
      faceYaw: Math.PI / 2,
      radius: 52 * s,
      scale: s
    },
    {
      id: 'catBed',
      label: '猫窝',
      action: 'sleep',
      x: padX + 10 * s,
      y: botAnchor - 12 * s,
      spotX: padX + 10 * s,
      spotY: botAnchor - 6 * s,
      faceYaw: 0.35,
      radius: 64 * s,
      scale: s
    },
    {
      id: 'foodBowl',
      label: '猫粮',
      action: 'eat',
      x: width - padX,
      y: botAnchor - 10 * s,
      spotX: width - padX - 34 * s,
      spotY: botAnchor - 6 * s,
      faceYaw: Math.PI / 2,
      radius: 52 * s,
      scale: s
    }
  ];
}

export function hitFacility(facilities, x, y) {
  for (const f of facilities) {
    if (hypot(x - f.x, y - f.y) <= f.radius) return f;
  }
  return null;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// Feathered radial-gradient soft shadow helper for all playground props & facilities
function softShadow(ctx, x, y, rx, ry, alpha = 0.42, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(56, 34, 16, ${alpha})`);
  g.addColorStop(0.55, `rgba(56, 34, 16, ${alpha * 0.56})`);
  g.addColorStop(1, 'rgba(56, 34, 16, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawPawMark(ctx, x, y, r, color, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.25, r * 0.62, r * 0.48, 0, 0, TAU);
  ctx.fill();
  const toes = [[-0.58, -0.32], [-0.2, -0.58], [0.2, -0.58], [0.58, -0.32]];
  for (const [tx, ty] of toes) {
    ctx.beginPath();
    ctx.ellipse(tx * r, ty * r, r * 0.21, r * 0.27, tx * 0.35, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawWallArt(ctx, wallY, width, s) {
  ctx.save();
  // Subtle cream tile grid on upper wall
  ctx.strokeStyle = 'rgba(218, 198, 168, 0.28)';
  ctx.lineWidth = 1;
  const tile = max(24, 34 * s);
  for (let x = 0; x < width; x += tile) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, wallY); ctx.stroke();
  }
  for (let y = tile; y < wallY; y += tile) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
  }

  // Sunlit arched window on upper right-center (outer silhouette outline only)
  const winX = width * 0.67;
  const winW = 74 * s;
  const winH = min(wallY - 18 * s, 96 * s);
  if (winH > 42) {
    const winTop = wallY - winH;
    // Layered warm golden sunbeam spilling diagonally down-left onto the floor
    const beam = ctx.createLinearGradient(winX + 10 * s, wallY, winX - 110 * s, wallY + 290 * s);
    beam.addColorStop(0, 'rgba(255, 250, 216, 0.50)');
    beam.addColorStop(0.55, 'rgba(255, 244, 200, 0.20)');
    beam.addColorStop(1, 'rgba(255, 242, 196, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(winX - winW / 2, wallY);
    ctx.lineTo(winX + winW / 2, wallY);
    ctx.lineTo(winX + winW / 2 - 72 * s, wallY + 300 * s);
    ctx.lineTo(winX - winW / 2 - 155 * s, wallY + 300 * s);
    ctx.closePath();
    ctx.fill();

    // Soft sunlit floor glow pool where the window light hits the room
    const pool = ctx.createRadialGradient(winX - 58 * s, wallY + 135 * s, 10 * s, winX - 58 * s, wallY + 135 * s, 165 * s);
    pool.addColorStop(0, 'rgba(255, 250, 222, 0.34)');
    pool.addColorStop(1, 'rgba(255, 248, 214, 0)');
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.ellipse(winX - 58 * s, wallY + 135 * s, 165 * s, 96 * s, -0.18, 0, TAU);
    ctx.fill();

    const traceArch = () => {
      ctx.beginPath();
      ctx.arc(winX, winTop + winW / 2, winW / 2, Math.PI, 0);
      ctx.lineTo(winX + winW / 2, wallY);
      ctx.lineTo(winX - winW / 2, wallY);
      ctx.closePath();
    };
    ctx.fillStyle = '#dff1fb';
    traceArch();
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#fff3b8';
    ctx.beginPath();
    ctx.arc(winX + 14 * s, winTop + 28 * s, 14 * s, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.arc(winX - 12 * s, winTop + 46 * s, 11 * s, 0, TAU);
    ctx.arc(winX + 1 * s, winTop + 43 * s, 13 * s, 0, TAU);
    ctx.arc(winX + 15 * s, winTop + 47 * s, 9.5 * s, 0, TAU);
    ctx.fill();
    // Soft pale mullions (fill-tone, no dark ink)
    ctx.fillStyle = 'rgba(255, 252, 244, 0.72)';
    ctx.fillRect(winX - 1.2 * s, winTop + 4 * s, 2.4 * s, winH);
    ctx.fillRect(winX - winW / 2, winTop + winH * 0.56, winW, 2.4 * s);
    ctx.restore();

    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.6;
    traceArch();
    ctx.stroke();
  }

  // Cute framed wall picture & paw pennant (with soft drop shadows on the wall)
  const fx = width * 0.34;
  const fy = wallY - 56 * s;
  if (fy > 28) {
    // Frame soft drop shadow on wall
    ctx.save();
    ctx.shadowColor = 'rgba(76, 46, 22, 0.40)';
    ctx.shadowBlur = 11 * s;
    ctx.shadowOffsetX = -4 * s;
    ctx.shadowOffsetY = 5 * s;
    ctx.fillStyle = '#c59d7a';
    roundRect(ctx, fx - 26 * s, fy - 18 * s, 52 * s, 38 * s, 7 * s);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.6;
    roundRect(ctx, fx - 26 * s, fy - 18 * s, 52 * s, 38 * s, 7 * s);
    ctx.stroke();

    ctx.fillStyle = '#e7f4f2';
    roundRect(ctx, fx - 20 * s, fy - 12 * s, 40 * s, 26 * s, 4 * s);
    ctx.fill();
    ctx.fillStyle = '#eb8d70';
    ctx.beginPath();
    ctx.ellipse(fx - 2 * s, fy + 1 * s, 9 * s, 5.5 * s, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(fx + 6 * s, fy + 1 * s);
    ctx.lineTo(fx + 13 * s, fy - 4 * s);
    ctx.lineTo(fx + 13 * s, fy + 6 * s);
    ctx.closePath();
    ctx.fill();

    const px = fx + 54 * s;
    // Pennant soft drop shadow on wall
    ctx.save();
    ctx.shadowColor = 'rgba(76, 46, 22, 0.36)';
    ctx.shadowBlur = 10 * s;
    ctx.shadowOffsetX = -4 * s;
    ctx.shadowOffsetY = 5 * s;
    ctx.fillStyle = '#f8d2cc';
    ctx.beginPath();
    ctx.moveTo(px - 16 * s, fy - 16 * s);
    ctx.lineTo(px + 16 * s, fy - 16 * s);
    ctx.lineTo(px + 16 * s, fy + 18 * s);
    ctx.lineTo(px, fy + 8 * s);
    ctx.lineTo(px - 16 * s, fy + 18 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    drawPawMark(ctx, px, fy - 2 * s, 6.5 * s, '#fff7ef');
  }
  ctx.restore();
}

function drawAmbientProps(ctx, world, s) {
  const {width, topY, bottomY} = world;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1. Small sisal scratching post (soft feathered shadow)
  const spX = max(56 * s, width * 0.062);
  const spY = (topY + bottomY) * 0.54;
  softShadow(ctx, spX - 9 * s, spY + 26 * s, 38 * s, 13 * s, 0.38, -0.06);
  softShadow(ctx, spX - 1 * s, spY + 25 * s, 25 * s, 9.5 * s, 0.36, 0);
  ctx.fillStyle = '#b9ce8d';
  ctx.beginPath(); ctx.ellipse(spX, spY + 22 * s, 22 * s, 9 * s, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.5; ctx.stroke();

  ctx.fillStyle = '#e7cfa5';
  roundRect(ctx, spX - 8 * s, spY - 16 * s, 16 * s, 38 * s, 4 * s);
  ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.strokeStyle = 'rgba(168, 132, 92, 0.32)';
  ctx.lineWidth = 1.3;
  for (let ry = spY - 10 * s; ry <= spY + 14 * s; ry += 6 * s) {
    ctx.beginPath(); ctx.moveTo(spX - 6.5 * s, ry); ctx.lineTo(spX + 6.5 * s, ry + 1.5 * s); ctx.stroke();
  }
  // Flower topper (soft outer contour, no inner strokes)
  ctx.fillStyle = '#f8d57e';
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU - 0.3;
    ctx.beginPath();
    ctx.arc(spX + cos(a) * 8.5 * s, spY - 22 * s + sin(a) * 6 * s, 6.2 * s, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#f29b85';
  ctx.beginPath(); ctx.arc(spX, spY - 22 * s, 5.2 * s, 0, TAU); ctx.fill();

  // 2. Decorative pastel yarn ball (outer outline only)
  const yx = width - max(58 * s, width * 0.064);
  const yy = (topY + bottomY) * 0.56;
  ctx.strokeStyle = 'rgba(217, 122, 118, 0.7)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(yx - 12 * s, yy + 10 * s);
  ctx.bezierCurveTo(yx - 32 * s, yy + 18 * s, yx - 24 * s, yy + 28 * s, yx - 42 * s, yy + 24 * s);
  ctx.stroke();
  softShadow(ctx, yx - 6 * s, yy + 13 * s, 26 * s, 9 * s, 0.38, -0.06);
  softShadow(ctx, yx - 1 * s, yy + 12.5 * s, 15 * s, 6 * s, 0.36, 0);
  ctx.fillStyle = '#ef9a94';
  ctx.beginPath(); ctx.arc(yx, yy, 13.5 * s, 0, TAU); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 232, 228, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(yx - 4 * s, yy - 3 * s, 10 * s, -0.3, 1.4);
  ctx.stroke();

  ctx.restore();
}

// Cozy hand-drawn storybook room backdrop
export function drawPlaygroundBackdrop(ctx, world, time) {
  const {width, height, topY, bottomY, scale} = world;
  const s = max(0.6, min(1.15, scale * 0.92));
  const wallY = max(72, topY - 22 * s);

  ctx.save();
  const wallGrad = ctx.createLinearGradient(0, 0, 0, wallY);
  wallGrad.addColorStop(0, '#fcf6e8');
  wallGrad.addColorStop(1, '#f7ecd6');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, width, wallY);

  const floorGrad = ctx.createLinearGradient(0, wallY, 0, height);
  floorGrad.addColorStop(0, '#f4d9b8');
  floorGrad.addColorStop(0.55, '#f0d0aa');
  floorGrad.addColorStop(1, '#e8c499');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, wallY, width, height - wallY);

  // Subtle vertical wood planks
  const plankW = max(56, 74 * s);
  ctx.strokeStyle = 'rgba(176, 128, 84, 0.20)';
  ctx.lineWidth = 1.2;
  for (let x = 0; x < width; x += plankW) {
    ctx.beginPath(); ctx.moveTo(x, wallY); ctx.lineTo(x, height); ctx.stroke();
    const jOff = ((Math.round(x / plankW) % 2) * 0.5 + 0.35) * (height - wallY);
    ctx.beginPath(); ctx.moveTo(x, wallY + jOff); ctx.lineTo(x + plankW, wallY + jOff); ctx.stroke();
  }

  // Baseboard molding + soft wall-floor junction AO shadow
  const aoFloor = ctx.createLinearGradient(0, wallY + 2 * s, 0, wallY + 42 * s);
  aoFloor.addColorStop(0, 'rgba(92, 58, 28, 0.34)');
  aoFloor.addColorStop(1, 'rgba(92, 58, 28, 0)');
  ctx.fillStyle = aoFloor;
  ctx.fillRect(0, wallY + 2 * s, width, 40 * s);

  ctx.fillStyle = '#fff7e8';
  ctx.fillRect(0, wallY - 8 * s, width, 10 * s);
  ctx.strokeStyle = 'rgba(148, 114, 84, 0.28)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, wallY - 8 * s); ctx.lineTo(width, wallY - 8 * s);
  ctx.moveTo(0, wallY + 2 * s); ctx.lineTo(width, wallY + 2 * s);
  ctx.stroke();

  // Room corner ambient occlusion shadows (4 corners + gentle left/right room depth)
  const cornerR = max(width, height) * 0.36;
  const corners = [
    [0, 0, 0.34],
    [width, 0, 0.26],
    [0, height, 0.38],
    [width, height, 0.36]
  ];
  for (const [cx0, cy0, alpha] of corners) {
    const cg = ctx.createRadialGradient(cx0, cy0, 8, cx0, cy0, cornerR);
    cg.addColorStop(0, `rgba(88, 54, 24, ${alpha})`);
    cg.addColorStop(0.52, `rgba(88, 54, 24, ${alpha * 0.40})`);
    cg.addColorStop(1, 'rgba(88, 54, 24, 0)');
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle top-wall ceiling shade & bottom-floor edge shade for cozy framing
  const botShade = ctx.createLinearGradient(0, height - 105 * s, 0, height);
  botShade.addColorStop(0, 'rgba(88, 54, 24, 0)');
  botShade.addColorStop(1, 'rgba(88, 54, 24, 0.24)');
  ctx.fillStyle = botShade;
  ctx.fillRect(0, height - 105 * s, width, 105 * s);

  drawWallArt(ctx, wallY, width, s);

  // Center woven striped playground rug (soft outer outline only)
  const cx = width * 0.5;
  const cy = (topY + bottomY) * 0.53;
  const rugW = min(width * 0.56, max(300, 560 * s));
  const rugH = min((bottomY - topY) * 0.64, max(170, 300 * s));
  const rx = cx - rugW / 2;
  const ry = cy - rugH / 2;

  // Soft blurred rug shadow
  ctx.save();
  ctx.shadowColor = 'rgba(68, 42, 18, 0.34)';
  ctx.shadowBlur = 20 * s;
  ctx.shadowOffsetX = -5 * s;
  ctx.shadowOffsetY = 7 * s;
  ctx.fillStyle = '#fff9ec';
  roundRect(ctx, rx, ry, rugW, rugH, 26 * s);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(205, 170, 128, 0.72)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  const fringeStep = max(14, 18 * s);
  for (let fy = ry + 20 * s; fy <= ry + rugH - 20 * s; fy += fringeStep) {
    ctx.beginPath(); ctx.moveTo(rx - 8 * s, fy); ctx.lineTo(rx + 1, fy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(rx + rugW - 1, fy); ctx.lineTo(rx + rugW + 8 * s, fy); ctx.stroke();
  }

  ctx.save();
  roundRect(ctx, rx, ry, rugW, rugH, 26 * s);
  ctx.fillStyle = '#fff9ec';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = 'rgba(248, 224, 166, 0.44)';
  const stripeW = rugW / 7;
  for (let i = 1; i < 7; i += 2) ctx.fillRect(rx + i * stripeW, ry, stripeW, rugH);
  ctx.restore();

  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.6;
  roundRect(ctx, rx, ry, rugW, rugH, 26 * s);
  ctx.stroke();

  const pawCol = 'rgba(218, 174, 126, 0.34)';
  drawPawMark(ctx, cx - rugW * 0.34, cy - rugH * 0.24, 10 * s, pawCol, -0.25);
  drawPawMark(ctx, cx + rugW * 0.34, cy + rugH * 0.24, 10 * s, pawCol, 0.25);

  drawAmbientProps(ctx, world, s);

  ctx.fillStyle = 'rgba(255, 240, 186, 0.60)';
  for (let i = 0; i < 5; i++) {
    const px = cx + sin(time * 0.25 + i * 1.9) * rugW * 0.42;
    const py = cy + cos(time * 0.21 + i * 2.2) * rugH * 0.36;
    const r = (2 + sin(time * 1.5 + i) * 1.0) * s;
    ctx.beginPath(); ctx.arc(px, py, max(0.8, r), 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// 2.5D Isometric Cat House — BACK layer (shadow, doormat, dark cave interior)
function drawCatHouseBack(ctx, f) {
  const {x, y, scale: s} = f;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  // Feathered soft cast shadow (down-left from upper-right window) + contact AO
  softShadow(ctx, -11, 36, 86, 28, 0.42, -0.08);
  softShadow(ctx, 5, 33, 62, 19, 0.40, -0.06);

  // Soft doormat
  ctx.fillStyle = '#e7d5a8';
  ctx.beginPath();
  ctx.ellipse(20, 39, 25, 10, 0.22, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Dark cozy cave interior behind the doorway arch
  ctx.fillStyle = '#5a4134';
  ctx.beginPath();
  ctx.moveTo(-34, 30);
  ctx.lineTo(-34, -10);
  ctx.lineTo(8, -10);
  ctx.lineTo(8, 36);
  ctx.closePath();
  ctx.fill();

  // Interior olive-cream cushion floor
  ctx.fillStyle = '#c8d69b';
  ctx.beginPath();
  ctx.ellipse(-14, 29, 15, 6, 0.14, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// 2.5D Isometric Cat House — FRONT shell (cutout doorway arch + walls + shingled roof + outer silhouette only!)
// Drawn AFTER pets hiding inside the house so they genuinely sit inside the dark cave peeking out!
export function drawCatHouseFront(ctx, f, hovered = false) {
  const {x, y, scale: s} = f;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Right-side receding wall (no inner outline)
  ctx.fillStyle = '#ebd4b0';
  ctx.beginPath();
  ctx.moveTo(14, -12);
  ctx.lineTo(52, -24);
  ctx.lineTo(52, 22);
  ctx.lineTo(14, 36);
  ctx.closePath();
  ctx.fill();

  // Soft side wood plank tint
  ctx.strokeStyle = 'rgba(156, 120, 88, 0.22)';
  ctx.lineWidth = 1.2;
  for (const t of [0.33, 0.66]) {
    ctx.beginPath();
    ctx.moveTo(15, -12 + 48 * t);
    ctx.lineTo(51, -24 + 46 * t);
    ctx.stroke();
  }

  // Cute 4-pane side window (tonal fill only, no harsh stroke)
  ctx.fillStyle = '#fff5dc';
  ctx.beginPath();
  ctx.moveTo(24, -1); ctx.lineTo(44, -8); ctx.lineTo(44, 11); ctx.lineTo(24, 18);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(156, 120, 88, 0.36)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(34, -4.5); ctx.lineTo(34, 14.5);
  ctx.moveTo(24, 8.5); ctx.lineTo(44, 1.5);
  ctx.stroke();

  // Front-left gable wall WITH arched doorway cut out (evenodd!) so a hiding pet shows through the cave opening
  ctx.fillStyle = '#fbf0da';
  ctx.beginPath();
  // Outer gable face
  ctx.moveTo(-42, -16);
  ctx.lineTo(-14, -44);
  ctx.lineTo(14, -12);
  ctx.lineTo(14, 36);
  ctx.lineTo(-42, 26);
  ctx.closePath();
  // Arched doorway hole
  ctx.moveTo(-30, 28);
  ctx.lineTo(-30, 7);
  ctx.quadraticCurveTo(-30, -9, -14, -8);
  ctx.quadraticCurveTo(2, -7, 2, 11);
  ctx.lineTo(2, 34);
  ctx.closePath();
  ctx.fill('evenodd');

  // Paw emblem on gable above doorway
  drawPawMark(ctx, -14, -22, 6.0, '#c69a76', 0.12);

  // 2.5D Isometric Right Roof Slope
  const roofMain = hovered ? '#f38e73' : '#e67e63';
  const roofLight = hovered ? '#f9a892' : '#f19b82';
  ctx.fillStyle = roofMain;
  ctx.beginPath();
  ctx.moveTo(-14, -49);
  ctx.lineTo(26, -58);
  ctx.lineTo(59, -22);
  ctx.lineTo(20, -9);
  ctx.closePath();
  ctx.fill();

  // Soft tonal scalloped shingles (subtle, no heavy ink)
  ctx.strokeStyle = 'rgba(130, 68, 52, 0.22)';
  ctx.lineWidth = 1.4;
  for (let row = 1; row <= 2; row++) {
    const t = row / 3;
    const ax = -14 + 34 * t, ay = -49 + 40 * t;
    const bx = 26 + 33 * t, by = -58 + 36 * t;
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const u0 = k / 4, u1 = (k + 1) / 4;
      const sx = ax + (bx - ax) * u0, sy = ay + (by - ay) * u0;
      const ex = ax + (bx - ax) * u1, ey = ay + (by - ay) * u1;
      const mx = (sx + ex) / 2 + 2, my = (sy + ey) / 2 + 4.5;
      if (k === 0) ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx, my, ex, ey);
    }
    ctx.stroke();
  }

  // Front gable roof eave trim
  ctx.fillStyle = roofLight;
  ctx.beginPath();
  ctx.moveTo(-48, -14);
  ctx.lineTo(-14, -49);
  ctx.lineTo(20, -9);
  ctx.lineTo(14, -4);
  ctx.lineTo(-14, -39);
  ctx.lineTo(-42, -9);
  ctx.closePath();
  ctx.fill();

  // Single OUTER SILHOUETTE contour around the whole 2.5D house (~half cat outline thickness)
  ctx.strokeStyle = FAC_OUTLINE;
  ctx.lineWidth = FAC_WIDTH;
  ctx.beginPath();
  ctx.moveTo(-48, -14);
  ctx.lineTo(-14, -49);
  ctx.lineTo(26, -58);
  ctx.lineTo(59, -22);
  ctx.lineTo(52, -19);
  ctx.lineTo(52, 22);
  ctx.lineTo(14, 36);
  ctx.lineTo(-42, 26);
  ctx.lineTo(-42, -9);
  ctx.closePath();
  ctx.stroke();

  ctx.restore();
}

// 2.5D Plush Cushion Cat Bed (outer contour only)
function drawCatBed(ctx, f, hovered) {
  const {x, y, scale: s} = f;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  // Feathered soft cast shadow + contact AO under catBed
  softShadow(ctx, -10, 19, 75, 29, 0.42, -0.04);
  softShadow(ctx, -1, 15, 60, 23, 0.38, 0);

  // 2.5D side bolster base
  ctx.fillStyle = hovered ? '#f6be79' : '#ebb06b';
  ctx.beginPath();
  ctx.ellipse(0, 8, 54, 24, 0, 0, TAU);
  ctx.fill();

  // Top plush rim
  ctx.fillStyle = hovered ? '#fcd197' : '#f7c583';
  ctx.beginPath();
  ctx.ellipse(0, 2, 54, 22, 0, 0, TAU);
  ctx.fill();

  // Subtle puff crease accents
  ctx.strokeStyle = 'rgba(176, 126, 78, 0.22)';
  ctx.lineWidth = 1.4;
  for (const ang of [-2.4, -0.7, 0.7, 2.4]) {
    ctx.beginPath();
    ctx.moveTo(cos(ang) * 38, 2 + sin(ang) * 15);
    ctx.lineTo(cos(ang) * 51, 2 + sin(ang) * 20);
    ctx.stroke();
  }

  // Inner soft cream pillow (fill only, no inner stroke)
  ctx.fillStyle = '#fff8ea';
  ctx.beginPath();
  ctx.ellipse(0, 3, 37, 15, 0, 0, TAU);
  ctx.fill();
  drawPawMark(ctx, 0, 4, 8, 'rgba(210, 154, 102, 0.36)');

  // Outer silhouette outline only (~half cat outline thickness)
  ctx.strokeStyle = FAC_OUTLINE;
  ctx.lineWidth = FAC_WIDTH;
  ctx.beginPath();
  ctx.ellipse(0, 5, 54, 25, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

// 2.5D Ceramic Water Bowl (outer contour only, soft flat inner fills)
function drawWaterBowl(ctx, f, time, hovered) {
  const {x, y, scale: s} = f;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  // Feathered soft shadow under coaster
  softShadow(ctx, -5, 16, 54, 21, 0.40, -0.04);

  // Soft pastel coaster
  ctx.fillStyle = '#dcedf7';
  ctx.beginPath();
  ctx.ellipse(0, 12, 42, 16, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Feathered bowl shadow onto coaster
  softShadow(ctx, -5, 15, 36, 13.5, 0.42, -0.06);

  // Ceramic bowl side
  ctx.fillStyle = hovered ? '#88c8ee' : '#76b9e2';
  ctx.beginPath();
  ctx.moveTo(-28, -2);
  ctx.quadraticCurveTo(-32, 19, 0, 21);
  ctx.quadraticCurveTo(32, 19, 28, -2);
  ctx.closePath();
  ctx.fill();

  // Bowl top rim & water surface (fill only)
  ctx.fillStyle = '#f2faff';
  ctx.beginPath();
  ctx.ellipse(0, -2, 28, 11, 0, 0, TAU);
  ctx.fill();

  ctx.fillStyle = '#7ed1f5';
  ctx.beginPath();
  ctx.ellipse(0, -1, 22, 8, 0, 0, TAU);
  ctx.fill();

  const rip = (time * 0.72) % 1;
  ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - rip) * 0.72})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, -1, 4 + rip * 14, 1.5 + rip * 5, 0, 0, TAU);
  ctx.stroke();

  // Water drop emblem
  ctx.fillStyle = '#f2faff';
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.quadraticCurveTo(5, 13, 0, 15.5);
  ctx.quadraticCurveTo(-5, 13, 0, 6);
  ctx.fill();

  // Outer silhouette of bowl (~half cat outline thickness)
  ctx.strokeStyle = FAC_OUTLINE;
  ctx.lineWidth = FAC_WIDTH;
  ctx.beginPath();
  ctx.ellipse(0, -2, 28, 11, 0, Math.PI, TAU);
  ctx.quadraticCurveTo(32, 19, 0, 21);
  ctx.quadraticCurveTo(-32, 19, -28, -2);
  ctx.stroke();
  ctx.restore();
}

// 2.5D Ceramic Kibble Bowl (outer contour only, soft fills)
function drawFoodBowl(ctx, f, hovered) {
  const {x, y, scale: s} = f;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  // Feathered soft shadow under placemat
  softShadow(ctx, -5, 16, 54, 21, 0.40, -0.04);

  // Woven placemat
  ctx.fillStyle = '#f7dfbe';
  ctx.beginPath();
  ctx.ellipse(0, 12, 42, 16, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Feathered bowl shadow onto placemat
  softShadow(ctx, -5, 15, 36, 13.5, 0.44, -0.06);

  // Bowl base
  ctx.fillStyle = hovered ? '#f49a7c' : '#e98968';
  ctx.beginPath();
  ctx.moveTo(-28, -2);
  ctx.quadraticCurveTo(-32, 19, 0, 21);
  ctx.quadraticCurveTo(32, 19, 28, -2);
  ctx.closePath();
  ctx.fill();

  // Bowl rim
  ctx.fillStyle = '#fff6ec';
  ctx.beginPath();
  ctx.ellipse(0, -2, 28, 11, 0, 0, TAU);
  ctx.fill();

  // Kibble mound (soft tonal fills, no inner dark strokes)
  const kibbles = [
    [-12, -2, 5.4, '#9a613c'], [-4, -5, 6, '#ab6d45'], [5, -5, 6, '#925a36'], [13, -2, 5.2, '#a36640'],
    [-8, 1, 5.4, '#8d5633'], [0, -1, 6.2, '#a66942'], [8, 1, 5.3, '#965d38'], [-2, -8, 5.2, '#b3754c'], [5, -8, 4.8, '#9f643e']
  ];
  for (const [kx, ky, kr, col] of kibbles) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(kx, ky, kr, kr * 0.72, 0.2, 0, TAU);
    ctx.fill();
  }

  // Fish emblem on bowl front
  ctx.fillStyle = '#fff6ec';
  ctx.beginPath();
  ctx.ellipse(-1, 11.5, 6, 3.5, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4, 11.5); ctx.lineTo(9, 8.5); ctx.lineTo(9, 14.5); ctx.closePath();
  ctx.fill();

  // Outer silhouette of bowl (~half cat outline thickness)
  ctx.strokeStyle = FAC_OUTLINE;
  ctx.lineWidth = FAC_WIDTH;
  ctx.beginPath();
  ctx.ellipse(0, -2, 28, 11, 0, Math.PI, TAU);
  ctx.quadraticCurveTo(32, 19, 0, 21);
  ctx.quadraticCurveTo(-32, 19, -28, -2);
  ctx.stroke();
  ctx.restore();
}

export function drawFacilityLabel(ctx, f, hovered) {
  const {x, y, scale: s, label} = f;
  ctx.save();
  ctx.font = `700 ${Math.round(12 * max(0.85, s))}px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif`;
  const ly = y + (f.id === 'catHouse' ? 49 : 31) * s;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.85)';
  ctx.strokeText(label, x, ly);
  ctx.fillStyle = hovered ? '#c95f3f' : '#7b5b42';
  ctx.fillText(label, x, ly);
  ctx.restore();
}

export function drawFacilities(ctx, facilities, time, hoveredId = null, {deferCatHouseFront = false} = {}) {
  for (const f of facilities) {
    const hovered = f.id === hoveredId;
    if (hovered) {
      ctx.save();
      ctx.strokeStyle = 'rgba(232, 135, 102, 0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.ellipse(f.x, f.y + 12 * f.scale, f.radius * 0.92, f.radius * 0.56, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (f.id === 'catHouse') {
      drawCatHouseBack(ctx, f);
      if (!deferCatHouseFront) drawCatHouseFront(ctx, f, hovered);
    } else if (f.id === 'catBed') drawCatBed(ctx, f, hovered);
    else if (f.id === 'waterBowl') drawWaterBowl(ctx, f, time, hovered);
    else if (f.id === 'foodBowl') drawFoodBowl(ctx, f, hovered);
    drawFacilityLabel(ctx, f, hovered);
  }
}

// Kept as no-op export for API compatibility (user requested no droplet/crumb particle FX)
export function drawFacilityFX() {}

import {TAU} from '../engine/math.js';
const {sin, cos, min, max, hypot} = Math;

// Soft outer-only outline for background decor, and ~half-cat-width outer contour for interactive facilities
const OUTLINE = 'rgba(138, 104, 74, 0.36)';
const FAC_OUTLINE = 'rgba(98, 68, 46, 0.72)';
const FAC_WIDTH = 2.9;

export function getFacilities(world) {
  const {width, topY, bottomY, scale} = world;
  const s = max(0.55, min(1.12, scale * 0.92));
  // Pure normalized room anchors so facilities align identically across phone, laptop, and 4K screens!
  const spanY = max(1, bottomY - topY);
  const leftX = width * 0.12;
  const rightX = width * 0.88;
  const topAnchor = topY + spanY * 0.08;
  const botAnchor = topY + spanY * 0.92;

  return [
    {
      id: 'catHouse',
      label: '猫屋',
      action: 'hide',
      x: leftX,
      y: topAnchor - 10 * s,
      approachX: leftX + 26 * s,
      approachY: topAnchor + 48 * s,
      spotX: leftX + 22 * s,
      spotY: topAnchor + 38 * s,
      faceYaw: 0.42,
      radius: 92 * s,
      scale: s
    },
    {
      id: 'waterBowl',
      label: '饮水',
      action: 'drink',
      x: rightX,
      y: topAnchor + 6 * s,
      spotX: rightX - 38 * s,
      spotY: topAnchor + 10 * s,
      faceYaw: Math.PI / 2,
      radius: 52 * s,
      scale: s
    },
    {
      id: 'catBed',
      label: '猫窝',
      action: 'sleep',
      x: leftX,
      y: botAnchor - 4 * s,
      spotX: leftX,
      spotY: botAnchor + 2 * s,
      faceYaw: 0.35,
      radius: 64 * s,
      scale: s
    },
    {
      id: 'foodBowl',
      label: '猫粮',
      action: 'eat',
      x: rightX,
      y: botAnchor - 2 * s,
      spotX: rightX - 38 * s,
      spotY: botAnchor + 2 * s,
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

// Feathered radial-gradient soft shadow helper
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
  // Staggered warm parchment brick/stone wall courses (like reference image)
  ctx.strokeStyle = 'rgba(206, 180, 146, 0.34)';
  ctx.lineWidth = 1.1;
  const rowH = max(22, 28 * s);
  const colW = max(56, 72 * s);
  let rowIdx = 0;
  for (let y = rowH; y < wallY; y += rowH) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    const off = (rowIdx % 2) * (colW * 0.5);
    for (let x = off; x < width; x += colW) {
      ctx.beginPath(); ctx.moveTo(x, y - rowH); ctx.lineTo(x, y); ctx.stroke();
    }
    rowIdx++;
  }

  // Sunlit arched window with warm wooden frame & sill + dappled window-pane light beams
  const winX = width * 0.74;
  const winW = 86 * s;
  const winH = min(wallY - 14 * s, 108 * s);
  if (winH > 42) {
    const winTop = wallY - winH;
    // Layered warm golden sunbeam spilling diagonally down-left
    const beam = ctx.createLinearGradient(winX + 12 * s, wallY, winX - 150 * s, wallY + 320 * s);
    beam.addColorStop(0, 'rgba(255, 250, 214, 0.54)');
    beam.addColorStop(0.55, 'rgba(255, 244, 198, 0.22)');
    beam.addColorStop(1, 'rgba(255, 242, 194, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(winX - winW / 2, wallY);
    ctx.lineTo(winX + winW / 2, wallY);
    ctx.lineTo(winX + winW / 2 - 92 * s, wallY + 330 * s);
    ctx.lineTo(winX - winW / 2 - 195 * s, wallY + 330 * s);
    ctx.closePath();
    ctx.fill();

    // Soft dappled window-pane light patches on the floorboards
    const panes = [[-72, 90, 48, 22], [-128, 126, 44, 20], [-95, 168, 52, 22], [-152, 204, 46, 18]];
    for (const [dx, dy, rx, ry] of panes) {
      const pg = ctx.createRadialGradient(winX + dx * s, wallY + dy * s, 4, winX + dx * s, wallY + dy * s, rx * s);
      pg.addColorStop(0, 'rgba(255, 252, 228, 0.36)');
      pg.addColorStop(1, 'rgba(255, 250, 220, 0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(winX + dx * s, wallY + dy * s, rx * s, ry * s, -0.25, 0, TAU);
      ctx.fill();
    }

    const traceArch = (inset = 0) => {
      const r = winW / 2 - inset;
      ctx.beginPath();
      ctx.arc(winX, winTop + winW / 2, max(4, r), Math.PI, 0);
      ctx.lineTo(winX + r, wallY - inset * 0.5);
      ctx.lineTo(winX - r, wallY - inset * 0.5);
      ctx.closePath();
    };

    // Outer wooden arch casing
    ctx.fillStyle = '#dfa96d';
    traceArch(0);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Sky glass interior
    ctx.fillStyle = '#8fd3f8';
    traceArch(6 * s);
    ctx.fill();
    ctx.save();
    ctx.clip();
    const sky = ctx.createLinearGradient(winX, winTop, winX, wallY);
    sky.addColorStop(0, '#7ccaf6');
    sky.addColorStop(1, '#dcf4ff');
    ctx.fillStyle = sky;
    ctx.fillRect(winX - winW, winTop, winW * 2, winH + 10);
    // Fluffy white clouds
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.beginPath();
    ctx.arc(winX - 14 * s, winTop + 56 * s, 14 * s, 0, TAU);
    ctx.arc(winX + 2 * s, winTop + 50 * s, 16 * s, 0, TAU);
    ctx.arc(winX + 18 * s, winTop + 56 * s, 13 * s, 0, TAU);
    ctx.fill();
    // Warm wooden window muntins
    ctx.fillStyle = '#dfa96d';
    ctx.fillRect(winX - 2.6 * s, winTop + 4 * s, 5.2 * s, winH);
    ctx.fillRect(winX - winW / 2, winTop + winH * 0.52, winW, 5.2 * s);
    ctx.restore();

    // Wooden window sill ledge
    ctx.fillStyle = '#e5b378';
    roundRect(ctx, winX - winW / 2 - 7 * s, wallY - 5 * s, winW + 14 * s, 9 * s, 3 * s);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  // Cute framed fish picture & paw pennant on upper left-center
  const fx = width * 0.30;
  const fy = wallY - 56 * s;
  if (fy > 28) {
    ctx.save();
    ctx.shadowColor = 'rgba(76, 46, 22, 0.38)';
    ctx.shadowBlur = 11 * s;
    ctx.shadowOffsetX = -4 * s;
    ctx.shadowOffsetY = 5 * s;
    ctx.fillStyle = '#cfa072';
    roundRect(ctx, fx - 27 * s, fy - 19 * s, 54 * s, 40 * s, 5 * s);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.6;
    roundRect(ctx, fx - 27 * s, fy - 19 * s, 54 * s, 40 * s, 5 * s);
    ctx.stroke();

    ctx.fillStyle = '#f5ead6';
    roundRect(ctx, fx - 21 * s, fy - 13 * s, 42 * s, 28 * s, 3 * s);
    ctx.fill();
    // Cute pastel slate-blue fish illustration
    ctx.fillStyle = '#9db4bd';
    ctx.beginPath();
    ctx.ellipse(fx - 2 * s, fy + 1 * s, 10 * s, 5.5 * s, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(fx + 7 * s, fy + 1 * s);
    ctx.lineTo(fx + 14 * s, fy - 4.5 * s);
    ctx.lineTo(fx + 14 * s, fy + 6.5 * s);
    ctx.closePath();
    ctx.fill();

    // Pink paw pennant with wooden dowel & fringe
    const px = fx + 58 * s;
    ctx.save();
    ctx.shadowColor = 'rgba(76, 46, 22, 0.34)';
    ctx.shadowBlur = 10 * s;
    ctx.shadowOffsetX = -4 * s;
    ctx.shadowOffsetY = 5 * s;
    ctx.fillStyle = '#f4b5ac';
    ctx.beginPath();
    ctx.moveTo(px - 17 * s, fy - 16 * s);
    ctx.lineTo(px + 17 * s, fy - 16 * s);
    ctx.lineTo(px + 17 * s, fy + 14 * s);
    ctx.lineTo(px, fy + 24 * s);
    ctx.lineTo(px - 17 * s, fy + 14 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Wooden dowel bar
    ctx.fillStyle = '#d39e68';
    roundRect(ctx, px - 20 * s, fy - 19 * s, 40 * s, 5 * s, 2.5 * s);
    ctx.fill();
    drawPawMark(ctx, px, fy + 2 * s, 7.2 * s, '#fff4ea');
  }
  ctx.restore();
}

function drawAmbientProps(ctx, world, s) {
  const {width, topY, bottomY} = world;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1. Mini sisal scratching post right beside the cat house (like reference image)
  const spX = max(184 * s, width * 0.235);
  const spY = topY + 12 * s;
  softShadow(ctx, spX - 8 * s, spY + 25 * s, 32 * s, 11 * s, 0.38, -0.06);
  softShadow(ctx, spX - 1 * s, spY + 24 * s, 21 * s, 8 * s, 0.34, 0);
  ctx.fillStyle = '#dfb17a';
  ctx.beginPath(); ctx.ellipse(spX, spY + 22 * s, 20 * s, 8 * s, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.5; ctx.stroke();

  ctx.fillStyle = '#e8d0a2';
  roundRect(ctx, spX - 7.5 * s, spY - 14 * s, 15 * s, 36 * s, 4 * s);
  ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.strokeStyle = 'rgba(164, 128, 86, 0.36)';
  ctx.lineWidth = 1.3;
  for (let ry = spY - 9 * s; ry <= spY + 14 * s; ry += 5.5 * s) {
    ctx.beginPath(); ctx.moveTo(spX - 6 * s, ry); ctx.lineTo(spX + 6 * s, ry + 1.4 * s); ctx.stroke();
  }
  // Cute sage-green cactus/flower topper
  ctx.fillStyle = '#9ec47c';
  ctx.beginPath(); ctx.arc(spX, spY - 18 * s, 9.5 * s, 0, TAU); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.4; ctx.stroke();

  // 2. Decorative pastel pink yarn ball on the mid-right edge
  const yx = width - max(60 * s, width * 0.068);
  const yy = (topY + bottomY) * 0.56;
  softShadow(ctx, yx - 6 * s, yy + 13 * s, 24 * s, 8.5 * s, 0.38, -0.06);
  softShadow(ctx, yx - 1 * s, yy + 12.5 * s, 14 * s, 5.5 * s, 0.34, 0);
  ctx.fillStyle = '#f29ea8';
  ctx.beginPath(); ctx.arc(yx, yy, 13 * s, 0, TAU); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 232, 236, 0.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(yx - 3 * s, yy - 3 * s, 9.5 * s, -0.3, 1.5);
  ctx.stroke();

  ctx.restore();
}

export function drawPlaygroundBackdrop(ctx, world, time) {
  const {width, height, topY, bottomY, scale} = world;
  const s = max(0.6, min(1.15, scale * 0.92));
  const wallY = max(72, topY - 22 * s);

  ctx.save();
  // 1. Warm parchment cream wall
  const wallGrad = ctx.createLinearGradient(0, 0, 0, wallY);
  wallGrad.addColorStop(0, '#f3e5cf');
  wallGrad.addColorStop(1, '#f7ecda');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, width, wallY);

  // 2. Rich honey-amber wooden floorboards
  const floorGrad = ctx.createLinearGradient(0, wallY, 0, height);
  floorGrad.addColorStop(0, '#ebb97a');
  floorGrad.addColorStop(0.5, '#f2c68b');
  floorGrad.addColorStop(1, '#e5b272');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, wallY, width, height - wallY);

  // Subtle alternating vertical wood planks
  const plankW = max(52, 66 * s);
  let pIdx = 0;
  for (let x = 0; x < width; x += plankW) {
    if (pIdx % 2 === 1) {
      ctx.fillStyle = 'rgba(255, 240, 210, 0.14)';
      ctx.fillRect(x, wallY, plankW, height - wallY);
    }
    ctx.strokeStyle = 'rgba(154, 102, 52, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x, wallY); ctx.lineTo(x, height); ctx.stroke();
    const jOff = ((pIdx % 3) * 0.28 + 0.22) * (height - wallY);
    ctx.beginPath(); ctx.moveTo(x, wallY + jOff); ctx.lineTo(x + plankW, wallY + jOff); ctx.stroke();
    pIdx++;
  }

  // Baseboard wall-floor contact AO shadow
  const aoFloor = ctx.createLinearGradient(0, wallY + 2 * s, 0, wallY + 42 * s);
  aoFloor.addColorStop(0, 'rgba(92, 54, 22, 0.36)');
  aoFloor.addColorStop(1, 'rgba(92, 54, 22, 0)');
  ctx.fillStyle = aoFloor;
  ctx.fillRect(0, wallY + 2 * s, width, 40 * s);

  // Rich honey-cedar baseboard molding (like reference image)
  ctx.fillStyle = '#c88d55';
  ctx.fillRect(0, wallY - 10 * s, width, 12 * s);
  ctx.fillStyle = '#dfa972';
  ctx.fillRect(0, wallY - 10 * s, width, 3 * s);
  ctx.strokeStyle = 'rgba(116, 74, 38, 0.42)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, wallY + 2 * s); ctx.lineTo(width, wallY + 2 * s);
  ctx.stroke();

  // Room 4-corner ambient occlusion shadows
  const cornerR = max(width, height) * 0.36;
  const corners = [
    [0, 0, 0.34],
    [width, 0, 0.26],
    [0, height, 0.38],
    [width, height, 0.36]
  ];
  for (const [cx0, cy0, alpha] of corners) {
    const cg = ctx.createRadialGradient(cx0, cy0, 8, cx0, cy0, cornerR);
    cg.addColorStop(0, `rgba(88, 52, 22, ${alpha})`);
    cg.addColorStop(0.52, `rgba(88, 52, 22, ${alpha * 0.40})`);
    cg.addColorStop(1, 'rgba(88, 52, 22, 0)');
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, width, height);
  }
  const botShade = ctx.createLinearGradient(0, height - 105 * s, 0, height);
  botShade.addColorStop(0, 'rgba(88, 52, 22, 0)');
  botShade.addColorStop(1, 'rgba(88, 52, 22, 0.24)');
  ctx.fillStyle = botShade;
  ctx.fillRect(0, height - 105 * s, width, 105 * s);

  drawWallArt(ctx, wallY, width, s);

  // 3. Large warm cream-butter woven rug with symmetrical side accent stripes & knotted fringes (matching reference!)
  const cx = width * 0.5;
  const cy = (topY + bottomY) * 0.50;
  const rugW = min(width * 0.58, max(310, 590 * s));
  const rugH = min((bottomY - topY) * 0.60, max(165, 285 * s));
  const rx = cx - rugW / 2;
  const ry = cy - rugH / 2;

  ctx.save();
  ctx.shadowColor = 'rgba(68, 40, 16, 0.34)';
  ctx.shadowBlur = 20 * s;
  ctx.shadowOffsetX = -5 * s;
  ctx.shadowOffsetY = 7 * s;
  ctx.fillStyle = '#fdf3d3';
  roundRect(ctx, rx, ry, rugW, rugH, 10 * s);
  ctx.fill();
  ctx.restore();

  // Knotted fringe tassels on left & right edges
  ctx.strokeStyle = '#efe0bc';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  const fringeStep = max(11, 14 * s);
  for (let fy = ry + 10 * s; fy <= ry + rugH - 10 * s; fy += fringeStep) {
    ctx.beginPath(); ctx.moveTo(rx - 10 * s, fy); ctx.lineTo(rx + 1, fy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(rx + rugW - 1, fy); ctx.lineTo(rx + rugW + 10 * s, fy); ctx.stroke();
  }

  // Rug surface + symmetrical woven golden border bands on left & right
  ctx.save();
  roundRect(ctx, rx, ry, rugW, rugH, 10 * s);
  ctx.fillStyle = '#fdf3d3';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = 'rgba(242, 212, 128, 0.58)';
  ctx.fillRect(rx + rugW * 0.055, ry, rugW * 0.045, rugH);
  ctx.fillRect(rx + rugW * 0.118, ry, rugW * 0.016, rugH);
  ctx.fillRect(rx + rugW * 0.90, ry, rugW * 0.045, rugH);
  ctx.fillRect(rx + rugW * 0.866, ry, rugW * 0.016, rugH);
  ctx.restore();

  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.5;
  roundRect(ctx, rx, ry, rugW, rugH, 10 * s);
  ctx.stroke();

  drawAmbientProps(ctx, world, s);
  ctx.restore();
}

function traceRoundedPoly(ctx, pts, defaultR = 7) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const r = curr[2] ?? defaultR;
    const dx1 = prev[0] - curr[0], dy1 = prev[1] - curr[1];
    const dx2 = next[0] - curr[0], dy2 = next[1] - curr[1];
    const l1 = Math.max(1, hypot(dx1, dy1));
    const l2 = Math.max(1, hypot(dx2, dy2));
    const c1 = Math.min(r, l1 * 0.45);
    const c2 = Math.min(r, l2 * 0.45);
    const ax = curr[0] + (dx1 / l1) * c1;
    const ay = curr[1] + (dy1 / l1) * c1;
    const bx = curr[0] + (dx2 / l2) * c2;
    const by = curr[1] + (dy2 / l2) * c2;
    if (i === 0) ctx.moveTo(ax, ay);
    else ctx.lineTo(ax, ay);
    ctx.quadraticCurveTo(curr[0], curr[1], bx, by);
  }
  ctx.closePath();
}

// Shared doorway arch path in local cat-house space (1.46x roomy scale so full-size 1.0x cats fit with zero shrinking!)
const CAT_HOUSE_SCALE = 1.46;

function traceCatHouseDoorPath(ctx) {
  ctx.moveTo(-2, 34);
  ctx.lineTo(-2, 8);
  ctx.quadraticCurveTo(-2, -19, 18, -20);
  ctx.quadraticCurveTo(38, -21, 38, 3);
  ctx.lineTo(38, 23);
  ctx.quadraticCurveTo(38, 27, 32, 28.5);
  ctx.lineTo(4, 36.5);
  ctx.quadraticCurveTo(-2, 38, -2, 34);
  ctx.closePath();
}

export function clipCatHouseDoor(ctx, f) {
  const s = f.scale * CAT_HOUSE_SCALE;
  ctx.translate(f.x, f.y);
  ctx.scale(s, s);
  ctx.beginPath();
  traceCatHouseDoorPath(ctx);
  ctx.clip();
}

// 2.5D Cozy Rounded Wooden Cat House facing front-right (large enough for full-scale pets!)
function drawCatHouseBack(ctx, f) {
  const s = f.scale * CAT_HOUSE_SCALE;
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.scale(s, s);

  softShadow(ctx, -8, 37, 86, 28, 0.40, -0.06);
  softShadow(ctx, 6, 34, 62, 19, 0.36, -0.04);

  // Dark cozy cave interior behind the front-right arched doorway
  ctx.fillStyle = '#5c412e';
  ctx.beginPath();
  traceRoundedPoly(ctx, [
    [-8, 36, 6],
    [-8, -14, 8],
    [43, -16, 8],
    [43, 24, 6]
  ]);
  ctx.fill();

  // Soft plush sage-green cushion floor inside cave
  ctx.fillStyle = '#9bb56c';
  ctx.beginPath();
  ctx.ellipse(17, 25, 22, 9.5, -0.22, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#b4cc84';
  ctx.beginPath();
  ctx.ellipse(17, 23, 18.5, 6.8, -0.22, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawCatHouseFront(ctx, f, hovered = false) {
  const s = f.scale * CAT_HOUSE_SCALE;
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Left-side receding wooden wall (softly rounded corners!)
  ctx.fillStyle = '#d9a973';
  ctx.beginPath();
  traceRoundedPoly(ctx, [
    [-48, -17, 6],
    [-10, -8, 5],
    [-10, 38, 8],
    [-48, 22, 9]
  ]);
  ctx.fill();

  // Subtle horizontal plank lines on left wall
  ctx.strokeStyle = 'rgba(128, 86, 46, 0.22)';
  ctx.lineWidth = 1.1;
  for (const t of [0.33, 0.66]) {
    ctx.beginPath();
    ctx.moveTo(-46, -16 + 38 * t);
    ctx.lineTo(-12, -7 + 44 * t);
    ctx.stroke();
  }

  // Cute rounded 4-pane window on left wall
  ctx.fillStyle = '#79684a';
  ctx.beginPath();
  traceRoundedPoly(ctx, [
    [-38, -2, 4.5],
    [-20, 3, 4.5],
    [-20, 20, 4.5],
    [-38, 14, 4.5]
  ]);
  ctx.fill();
  ctx.strokeStyle = '#e7be8a';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(-29, 1); ctx.lineTo(-29, 16.5);
  ctx.moveTo(-37.5, 6); ctx.lineTo(-20.5, 11.5);
  ctx.stroke();

  // Front-right gable wall WITH roomy rounded arched doorway cut out (evenodd)
  ctx.fillStyle = '#f2cfa0';
  ctx.beginPath();
  traceRoundedPoly(ctx, [
    [-10, -8, 6],
    [18, -42, 9],
    [44, -18, 7],
    [44, 22, 9],
    [-10, 38, 8]
  ]);
  traceCatHouseDoorPath(ctx);
  ctx.fill('evenodd');

  // Soft warm doorway arch rim highlight
  ctx.strokeStyle = 'rgba(148, 96, 54, 0.34)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  traceCatHouseDoorPath(ctx);
  ctx.stroke();

  // 2.5D Left Coral-Terracotta Shingled Roof Slope (rounded cozy storybook corners!)
  const roofMain = hovered ? '#f0866a' : '#e47a5e';
  const roofLight = hovered ? '#f8a58e' : '#f1987e';
  ctx.fillStyle = roofMain;
  ctx.beginPath();
  traceRoundedPoly(ctx, [
    [-54, -17, 9],
    [-22, -54, 11],
    [22, -45, 9],
    [-12, -4, 9]
  ]);
  ctx.fill();

  // Scalloped shingle tile rows
  ctx.strokeStyle = 'rgba(138, 60, 42, 0.25)';
  ctx.lineWidth = 1.3;
  for (let row = 1; row <= 3; row++) {
    const t = row / 4;
    const ax = -22 + (-30) * t, ay = -53 + 35 * t;
    const bx = 17 + (-30) * t, by = -45 + 39 * t;
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const u0 = k / 4, u1 = (k + 1) / 4;
      const sx = ax + (bx - ax) * u0, sy = ay + (by - ay) * u0;
      const ex = ax + (bx - ax) * u1, ey = ay + (by - ay) * u1;
      const mx = (sx + ex) / 2 - 2, my = (sy + ey) / 2 + 4.5;
      if (k === 0) ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx, my, ex, ey);
    }
    ctx.stroke();
  }

  // Front-right gable roof eave overhang (softly rounded)
  ctx.fillStyle = roofLight;
  ctx.beginPath();
  traceRoundedPoly(ctx, [
    [-14, -5, 7],
    [18, -46, 10],
    [50, -16, 8],
    [44, -11, 5],
    [18, -36, 7],
    [-10, -1, 5]
  ]);
  ctx.fill();

  // Single ~half-cat-width ROUNDED OUTER SILHOUETTE contour around the whole 2.5D house
  ctx.strokeStyle = FAC_OUTLINE;
  ctx.lineWidth = FAC_WIDTH / CAT_HOUSE_SCALE * 1.05;
  ctx.beginPath();
  traceRoundedPoly(ctx, [
    [-54, -17, 9],
    [-22, -54, 11],
    [18, -46, 10],
    [50, -16, 8],
    [44, -11, 4],
    [44, 22, 9],
    [-10, 38, 8],
    [-48, 22, 9],
    [-48, -14, 4]
  ]);
  ctx.stroke();
  ctx.restore();
}

// Fluffy Plush Apricot-and-Cream Spotted Donut Cat Bed (matching reference!)
function drawCatBed(ctx, f, hovered) {
  const {x, y, scale: s} = f;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  softShadow(ctx, -10, 19, 75, 29, 0.42, -0.04);
  softShadow(ctx, -1, 15, 60, 23, 0.38, 0);

  // Outer plush donut bolster with velvety gradient
  const g = ctx.createRadialGradient(-14, -10, 12, 0, 4, 58);
  g.addColorStop(0, hovered ? '#fbdba8' : '#f8d29a');
  g.addColorStop(0.65, hovered ? '#f0b876' : '#e8ac69');
  g.addColorStop(1, '#cf9152');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 5, 55, 26, 0, 0, TAU);
  ctx.fill();

  // Soft cream plush patches around the donut (matching reference!)
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 5, 55, 26, 0, 0, TAU);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 249, 236, 0.72)';
  const spots = [[-38, -2, 16, 11], [-4, -17, 17, 10], [36, -6, 16, 11], [28, 19, 17, 10], [-24, 18, 18, 10]];
  for (const [sx, sy, srx, sry] of spots) {
    ctx.beginPath(); ctx.ellipse(sx, sy, srx, sry, 0.15, 0, TAU); ctx.fill();
  }
  ctx.restore();

  // Cozy sunken center hollow
  const hollow = ctx.createRadialGradient(0, 4, 4, 0, 3, 33);
  hollow.addColorStop(0, '#f8e6c8');
  hollow.addColorStop(0.7, '#e6c394');
  hollow.addColorStop(1, '#c89b66');
  ctx.fillStyle = hollow;
  ctx.beginPath();
  ctx.ellipse(0, 3, 30, 13, 0, 0, TAU);
  ctx.fill();

  // Outer silhouette outline only (~half cat outline thickness)
  ctx.strokeStyle = FAC_OUTLINE;
  ctx.lineWidth = FAC_WIDTH;
  ctx.beginPath();
  ctx.ellipse(0, 5, 55, 26, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

// 2.5D Glossy Ceramic Water Bowl on braided rattan coaster (matching reference!)
export function drawWaterBowl(ctx, f, time, hovered) {
  const {x, y, scale: s} = f;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  softShadow(ctx, -5, 16, 54, 21, 0.40, -0.04);

  // Braided rattan coaster
  ctx.fillStyle = '#e7c68e';
  ctx.beginPath();
  ctx.ellipse(0, 12, 42, 16, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(154, 114, 66, 0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.ellipse(0, 12, 34, 12.5, 0, 0, TAU); ctx.stroke();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.ellipse(0, 12, 42, 16, 0, 0, TAU); ctx.stroke();

  softShadow(ctx, -5, 15, 36, 13.5, 0.42, -0.06);

  // Ceramic bowl side with glossy shading
  const bg = ctx.createLinearGradient(-28, 0, 28, 0);
  bg.addColorStop(0, hovered ? '#8cc9e8' : '#7ebce0');
  bg.addColorStop(0.45, hovered ? '#b2e0f5' : '#a4d5ee');
  bg.addColorStop(1, '#6fa9cc');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(-28, -2);
  ctx.quadraticCurveTo(-32, 19, 0, 21);
  ctx.quadraticCurveTo(32, 19, 28, -2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#eff9ff';
  ctx.beginPath(); ctx.ellipse(0, -2, 28, 11, 0, 0, TAU); ctx.fill();

  ctx.fillStyle = '#9dd9f2';
  ctx.beginPath(); ctx.ellipse(0, -1, 22, 8, 0, 0, TAU); ctx.fill();

  const rip = (time * 0.72) % 1;
  ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - rip) * 0.8})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, -1, 4 + rip * 14, 1.5 + rip * 5, 0, 0, TAU);
  ctx.stroke();

  // Outer silhouette of bowl
  ctx.strokeStyle = FAC_OUTLINE;
  ctx.lineWidth = FAC_WIDTH;
  ctx.beginPath();
  ctx.ellipse(0, -2, 28, 11, 0, Math.PI, TAU);
  ctx.quadraticCurveTo(32, 19, 0, 21);
  ctx.quadraticCurveTo(-32, 19, -28, -2);
  ctx.stroke();
  ctx.restore();
}

// 2.5D Coral Ceramic Kibble Bowl with paw emblem on woven placemat (matching reference!)
function drawFoodBowl(ctx, f, hovered) {
  const {x, y, scale: s} = f;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  softShadow(ctx, -5, 16, 54, 21, 0.40, -0.04);

  // Braided woven placemat
  ctx.fillStyle = '#edd2a2';
  ctx.beginPath();
  ctx.ellipse(0, 12, 44, 17, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(154, 114, 66, 0.32)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.ellipse(0, 12, 36, 13.5, 0, 0, TAU); ctx.stroke();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.ellipse(0, 12, 44, 17, 0, 0, TAU); ctx.stroke();

  softShadow(ctx, -5, 15, 36, 13.5, 0.44, -0.06);

  const bg = ctx.createLinearGradient(-28, 0, 28, 0);
  bg.addColorStop(0, hovered ? '#f4997a' : '#ea8868');
  bg.addColorStop(0.45, hovered ? '#fcb399' : '#f4a386');
  bg.addColorStop(1, '#d97657');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(-28, -2);
  ctx.quadraticCurveTo(-32, 19, 0, 21);
  ctx.quadraticCurveTo(32, 19, 28, -2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#fff5ea';
  ctx.beginPath(); ctx.ellipse(0, -2, 28, 11, 0, 0, TAU); ctx.fill();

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

  // Cute cream paw emblem on front of bowl (matching reference!)
  drawPawMark(ctx, 0, 12, 5.2, '#fff5ea');

  // Outer silhouette of bowl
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
  const ly = y + (f.id === 'catHouse' ? 68 : 31) * s;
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

export function drawFacilityFX() {}

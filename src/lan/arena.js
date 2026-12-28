import {TAU, clamp} from '../engine/math.js';
const {sin, cos, min, max, hypot} = Math;

export const ARENA_WORLD = {width: 1440, height: 820, scale: 1.32, topY: 184.16, bottomY: 762.96};

const FAC_OUTLINE = 'rgba(98, 68, 46, 0.72)';

function softShadow(ctx, x, y, rx, ry, alpha = 0.40, rot = 0) {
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

// 1. Mini Soccer Goal Zone placed at BOTTOM-CENTER (正下方), facing upward toward the rug
export function getGoalZone(world) {
  const {width, bottomY, scale} = world;
  const s = max(0.58, min(1.12, scale * 0.92));
  const x = width * 0.5;
  const y = bottomY - 12 * s;
  const halfW = 62 * 1.4 * s;
  const depth = 24 * s;
  const yFront = y - depth * 0.58;
  return {
    x, y, halfW, depth, yFront, scale: s,
    minX: x - halfW + 8 * s,
    maxX: x + halfW - 8 * s,
    minY: yFront,
    maxY: y + depth * 0.85
  };
}

export function isBallInGoal(goal, toy) {
  if (!goal || !toy) return false;
  return toy.x >= goal.minX && toy.x <= goal.maxX && toy.y >= goal.minY && toy.y <= goal.maxY;
}

export function crossedGoalLine(goal, toy, prevX, prevY) {
  if (!goal || prevY >= goal.yFront || toy.y < goal.yFront) return false;
  const t = (goal.yFront - prevY) / (toy.y - prevY);
  return isBallInGoal(goal, {x: prevX + (toy.x - prevX) * t, y: goal.yFront});
}

// Rebound the ball off the goal's front posts and left/right side nets so it can ONLY enter through the front mouth!
export function collideBallWithGoal(goal, toy, prevX = toy.x, prevY = toy.y) {
  if (!goal || !toy) return false;
  const s = goal.scale || 1;
  const xL = goal.x - goal.halfW;
  const xR = goal.x + goal.halfW;
  const {yFront} = goal;
  const yBack = goal.y + goal.depth * 0.78;
  const ballR = 15 * s;
  const postHitR = ballR + 5 * s;
  let hit = false;

  // 1. Front left & right goalposts (circular rebound)
  for (const px of [xL, xR]) {
    const dx = toy.x - px;
    const dy = toy.y - yFront;
    const d = hypot(dx, dy);
    if (d < postHitR) {
      const nx = d > 0.5 ? dx / d : (px === xL ? -1 : 1);
      const ny = d > 0.5 ? dy / d : -1;
      toy.x = px + nx * postHitR;
      toy.y = yFront + ny * postHitR;
      const vn = toy.vx * nx + toy.vy * ny;
      if (vn < 0) {
        toy.vx -= 1.78 * vn * nx;
        toy.vy -= 1.78 * vn * ny;
      }
      hit = true;
    }
  }

  // 2. Left & right side net walls (block side entry from outside; keep inside ball contained)
  if (toy.y >= yFront - ballR * 0.25 && toy.y <= yBack + ballR) {
    if (prevX <= xL && toy.x > xL - ballR && toy.x < goal.x) {
      toy.x = xL - ballR;
      toy.vx = -max(Math.abs(toy.vx) * 0.74, 30 * s);
      hit = true;
    } else if (prevX >= xR && toy.x < xR + ballR && toy.x > goal.x) {
      toy.x = xR + ballR;
      toy.vx = max(Math.abs(toy.vx) * 0.74, 30 * s);
      hit = true;
    } else if (prevX > xL && prevX < xR && toy.y >= yFront) {
      const innerPad = ballR * 0.65;
      if (toy.x < xL + innerPad) {
        toy.x = xL + innerPad;
        toy.vx = Math.abs(toy.vx) * 0.58;
        hit = true;
      } else if (toy.x > xR - innerPad) {
        toy.x = xR - innerPad;
        toy.vx = -Math.abs(toy.vx) * 0.58;
        hit = true;
      }
    }
  }

  return hit;
}

// Keep the ball from ever overlapping or resting on top of the 4 corner interactive facilities
export function collideBallWithFacilities(facilities, toy) {
  if (!facilities || !facilities.length || !toy) return false;
  let hit = false;
  for (const fac of facilities) {
    const s = fac.scale || 1;
    const ballR = 16 * s;
    const exclR = (fac.radius || 52 * s) * 0.86 + ballR;
    const dx = toy.x - fac.x;
    const dy = toy.y - fac.y;
    const d = hypot(dx, dy);
    if (d < exclR) {
      const nx = d > 0.5 ? dx / d : (fac.x < 400 ? 1 : -1);
      const ny = d > 0.5 ? dy / d : 1;
      toy.x = fac.x + nx * exclR;
      toy.y = fac.y + ny * exclR;
      const vn = toy.vx * nx + toy.vy * ny;
      if (vn < 0) {
        toy.vx -= 1.72 * vn * nx;
        toy.vy -= 1.72 * vn * ny;
      } else if (hypot(toy.vx, toy.vy) < 40 * s) {
        toy.vx += nx * 36 * s;
        toy.vy += ny * 36 * s;
      }
      hit = true;
    }
  }
  return hit;
}

function goalGeometry(goal) {
  const {x, y, halfW, depth, yFront, scale: s} = goal;
  const inset = 10 * s;
  const xFL = x - halfW;
  const xFR = x + halfW;
  const xBL = x - halfW + inset;
  const xBR = x + halfW - inset;
  const yBack = y + depth * 0.62;
  const hFront = 40 * s;
  const hBack = 24 * s;
  return {
    x, y, halfW, depth, s,
    xFL, xFR, xBL, xBR,
    yFront, yBack,
    yFT: yFront - hFront,
    yBT: yBack - hBack
  };
}

function drawPipe(ctx, x1, y1, x2, y2, radius, {body = '#fbf7f0', shade = '#d8cec1', highlight = '#ffffff'} = {}) {
  const d = max(1, hypot(x2 - x1, y2 - y1));
  const nx = -(y2 - y1) / d;
  const ny = (x2 - x1) / d;
  const off = radius * 0.34;

  // 1. Warm brown outer contour
  ctx.strokeStyle = FAC_OUTLINE;
  ctx.lineWidth = radius * 2 + 2.4;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // 2. Main cylindrical pipe body
  ctx.strokeStyle = body;
  ctx.lineWidth = radius * 2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // 3. Underside / shadow edge for 3D roundness
  ctx.strokeStyle = shade;
  ctx.lineWidth = radius * 0.72;
  ctx.beginPath();
  ctx.moveTo(x1 - nx * off, y1 - ny * off);
  ctx.lineTo(x2 - nx * off, y2 - ny * off);
  ctx.stroke();

  // 4. Crisp sunlit specular highlight
  ctx.strokeStyle = highlight;
  ctx.lineWidth = max(1, radius * 0.48);
  ctx.beginPath();
  ctx.moveTo(x1 + nx * off, y1 + ny * off);
  ctx.lineTo(x2 + nx * off, y2 + ny * off);
  ctx.stroke();
}

// Floor layer of the goal (drawn UNDER pets and ball)
export function drawGoalBase(ctx, goal, flashT = 0) {
  const g = goalGeometry(goal);
  const {x, y, halfW, depth, s, xFL, xFR, xBL, xBR, yFront, yBack} = g;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Feathered outer ground shadow
  softShadow(ctx, x - 3 * s, y + 7 * s, halfW * 1.18, depth * 1.25, 0.34);

  // Subtle pastel green goal crease semicircle in front of the mouth (facing up)
  ctx.fillStyle = flashT > 0 ? `rgba(128, 224, 168, ${0.28 + flashT * 0.35})` : 'rgba(156, 206, 152, 0.24)';
  ctx.beginPath();
  ctx.ellipse(x, yFront, halfW * 0.96, depth * 0.92, 0, Math.PI, TAU);
  ctx.closePath();
  ctx.fill();

  // Soft chalk arc & goal line on floor
  ctx.strokeStyle = flashT > 0 ? 'rgba(255, 255, 255, 0.92)' : 'rgba(255, 251, 240, 0.62)';
  ctx.lineWidth = 2.0 * s;
  ctx.beginPath();
  ctx.ellipse(x, yFront, halfW * 0.94, depth * 0.90, 0, Math.PI, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(xFL + 2 * s, yFront);
  ctx.lineTo(xFR - 2 * s, yFront);
  ctx.stroke();

  // Shaded recessed floor area inside the goal box (gives instant 3D depth)
  const innerGrad = ctx.createLinearGradient(x, yFront, x, yBack);
  innerGrad.addColorStop(0, flashT > 0 ? `rgba(128, 228, 172, ${0.22 + flashT * 0.25})` : 'rgba(116, 86, 56, 0.14)');
  innerGrad.addColorStop(1, 'rgba(84, 58, 36, 0.28)');
  ctx.fillStyle = innerGrad;
  ctx.beginPath();
  ctx.moveTo(xFL, yFront);
  ctx.lineTo(xFR, yFront);
  ctx.lineTo(xBR, yBack);
  ctx.lineTo(xBL, yBack);
  ctx.closePath();
  ctx.fill();

  // Ground-level base rails
  const rBase = 2.3 * s;
  drawPipe(ctx, xBL, yBack, xBR, yBack, rBase, {body: '#ede4d8', shade: '#c7bab0', highlight: '#faf6ef'});
  drawPipe(ctx, xFL, yFront, xBL, yBack, rBase, {body: '#f2eae0', shade: '#cfc3b6', highlight: '#fdfaf4'});
  drawPipe(ctx, xFR, yFront, xBR, yBack, rBase, {body: '#f2eae0', shade: '#cfc3b6', highlight: '#fdfaf4'});

  ctx.restore();
}

// Raised 3D goal frame & translucent net (drawn ABOVE pets and ball!)
export function drawGoalFront(ctx, goal, flashT = 0) {
  const g = goalGeometry(goal);
  const {s, xFL, xFR, xBL, xBR, yFront, yBack, yFT, yBT} = g;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const netLine = flashT > 0
    ? `rgba(255, 245, 200, ${0.52 + flashT * 0.30})`
    : 'rgba(118, 98, 82, 0.34)';

  // Helper to fill & grid a quad (p0, p1, p2, p3) in perspective
  const drawNetQuad = (p0, p1, p2, p3, fill, cols, rows) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.lineTo(p3[0], p3[1]);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = netLine;
    ctx.lineWidth = max(0.9, 1.15 * s);
    for (let i = 1; i < cols; i++) {
      const t = i / cols;
      const ax = p0[0] + (p1[0] - p0[0]) * t;
      const ay = p0[1] + (p1[1] - p0[1]) * t;
      const bx = p3[0] + (p2[0] - p3[0]) * t;
      const by = p3[1] + (p2[1] - p3[1]) * t;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    for (let j = 1; j < rows; j++) {
      const u = j / rows;
      const ax = p0[0] + (p3[0] - p0[0]) * u;
      const ay = p0[1] + (p3[1] - p0[1]) * u;
      const bx = p1[0] + (p2[0] - p1[0]) * u;
      const by = p1[1] + (p2[1] - p1[1]) * u;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
  };

  // 1. Front posts & crossbar (behind the sloped roof/back net? No — front mouth is in front of the ball,
  //    while the rear wall is closest to the viewer's bottom edge in top-down 2.5D!)
  //    In top-down 2.5D facing UP:
  //    yFront is further UP the screen (farther from viewer), yBack is further DOWN (closer to viewer).
  //    So draw order from far to near is:
  //    (a) Front posts & crossbar -> (b) Left & Right side nets -> (c) Sloped top roof net -> (d) Back net & rear pipes!
  const rFront = 3.2 * s;
  const rRear = 2.4 * s;

  // (a) Front goal posts & crossbar
  drawPipe(ctx, xFL, yFront, xFL, yFT, rFront);
  drawPipe(ctx, xFR, yFront, xFR, yFT, rFront);
  drawPipe(ctx, xFL, yFT, xFR, yFT, rFront);

  // Sporty coral-red accent bands near the front crossbar corners
  const bandLen = 11 * s;
  ctx.strokeStyle = '#e86f58';
  ctx.lineWidth = rFront * 1.95;
  ctx.beginPath();
  ctx.moveTo(xFL + 4 * s, yFT);
  ctx.lineTo(xFL + 4 * s + bandLen, yFT);
  ctx.moveTo(xFR - 4 * s, yFT);
  ctx.lineTo(xFR - 4 * s - bandLen, yFT);
  ctx.stroke();

  // (b) Left & Right slanted side net panels (slightly shaded for 3D side contrast)
  drawNetQuad([xFL, yFT], [xBL, yBT], [xBL, yBack], [xFL, yFront], 'rgba(244, 234, 220, 0.34)', 3, 4);
  drawNetQuad([xFR, yFT], [xBR, yBT], [xBR, yBack], [xFR, yFront], 'rgba(238, 226, 210, 0.38)', 3, 4);

  // (c) Sloped top roof net (brighter sunlit plane)
  drawNetQuad(
    [xFL, yFT], [xFR, yFT], [xBR, yBT], [xBL, yBT],
    flashT > 0 ? `rgba(255, 252, 225, ${0.44 + flashT * 0.25})` : 'rgba(255, 253, 248, 0.42)',
    8, 3
  );

  // (d) Back net wall (closest to viewer, translucent so pet & ball remain clearly visible inside!)
  drawNetQuad(
    [xBL, yBT], [xBR, yBT], [xBR, yBack], [xBL, yBack],
    'rgba(248, 240, 230, 0.36)',
    8, 3
  );

  // (e) Slanted side roof braces + rear upright supports + rear top bar
  drawPipe(ctx, xFL, yFT, xBL, yBT, rRear, {body: '#f7f2ea', shade: '#d4c9bc', highlight: '#ffffff'});
  drawPipe(ctx, xFR, yFT, xBR, yBT, rRear, {body: '#f7f2ea', shade: '#d4c9bc', highlight: '#ffffff'});
  drawPipe(ctx, xBL, yBT, xBL, yBack, rRear, {body: '#f2ebe1', shade: '#cfc3b6', highlight: '#fdfaf4'});
  drawPipe(ctx, xBR, yBT, xBR, yBack, rRear, {body: '#f2ebe1', shade: '#cfc3b6', highlight: '#fdfaf4'});
  drawPipe(ctx, xBL, yBT, xBR, yBT, rRear, {body: '#f7f2ea', shade: '#d4c9bc', highlight: '#ffffff'});

  // Corner joint caps for crisp miniature-furniture craft feel
  for (const [cx, cy, r] of [
    [xFL, yFT, rFront * 1.05], [xFR, yFT, rFront * 1.05],
    [xBL, yBT, rRear * 1.08], [xBR, yBT, rRear * 1.08]
  ]) {
    ctx.fillStyle = '#fffdf8';
    ctx.strokeStyle = FAC_OUTLINE;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

export function drawGoal(ctx, goal, flashT = 0) {
  drawGoalBase(ctx, goal, flashT);
  drawGoalFront(ctx, goal, flashT);
}

// 2. Slowly drifting sunlit patch on the rug (synced via roomTime across LAN)
export function getMovingSunspot(world, roomTime) {
  const {width, topY, bottomY, scale} = world;
  const s = max(0.6, min(1.15, scale * 0.92));
  const cx = width * 0.5 + sin(roomTime * 0.09) * min(width * 0.17, 175 * s);
  const cy = (topY + bottomY) * 0.52 + cos(roomTime * 0.065) * min((bottomY - topY) * 0.16, 66 * s);
  return {
    id: 'sunspot',
    label: '暖阳',
    x: cx,
    y: cy,
    rx: 68 * s,
    ry: 38 * s,
    radius: 54 * s,
    scale: s
  };
}

export function drawMovingSunspot(ctx, spot, time) {
  const {x, y, rx, ry} = spot;
  ctx.save();
  const pulse = 1 + sin(time * 1.4) * 0.04;
  const g = ctx.createRadialGradient(x, y, rx * 0.1, x, y, rx * pulse);
  g.addColorStop(0, 'rgba(255, 246, 186, 0.52)');
  g.addColorStop(0.58, 'rgba(255, 241, 174, 0.26)');
  g.addColorStop(1, 'rgba(255, 238, 165, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, rx * pulse, ry * pulse, -0.14, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// 3. Timed Roomba Patrol (sweeping straight across the living room)
export function drawRoomba(ctx, roomba, scale, time) {
  const s = max(0.6, min(1.12, scale * 0.92));
  const {x, y, angle} = roomba;
  const r = 27 * s;
  ctx.save();
  ctx.translate(x, y);

  // Feathered soft shadow
  softShadow(ctx, -4 * s, 9 * s, r * 1.25, r * 0.62, 0.42);

  // Spinning side sweeper brushes
  ctx.save();
  ctx.strokeStyle = 'rgba(130, 110, 92, 0.55)';
  ctx.lineWidth = 1.6 * s;
  for (const side of [-1, 1]) {
    const bx = cos(angle + side * 0.7) * (r * 0.78);
    const by = sin(angle + side * 0.7) * (r * 0.42);
    for (let k = 0; k < 3; k++) {
      const a = time * 12 * side + (k * TAU) / 3;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + cos(a) * 11 * s, by + sin(a) * 6 * s);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 2.5D cylindrical body side
  ctx.fillStyle = '#c8d0cb';
  ctx.beginPath();
  ctx.ellipse(0, 4 * s, r, r * 0.56, 0, 0, TAU);
  ctx.fill();

  // Top disc
  ctx.fillStyle = '#f5f7f4';
  ctx.beginPath();
  ctx.ellipse(0, -1 * s, r, r * 0.55, 0, 0, TAU);
  ctx.fill();

  // Inner sage bumper ring
  ctx.strokeStyle = '#9db8a4';
  ctx.lineWidth = 2.6 * s;
  ctx.beginPath();
  ctx.ellipse(0, -1 * s, r * 0.72, r * 0.39, 0, 0, TAU);
  ctx.stroke();

  // Center power button + blinking teal LED
  ctx.fillStyle = sin(time * 8) > 0 ? '#4fd1a5' : '#8de6c6';
  ctx.beginPath();
  ctx.arc(0, -1 * s, 4.2 * s, 0, TAU);
  ctx.fill();

  // Half-cat outer contour
  ctx.strokeStyle = FAC_OUTLINE;
  ctx.lineWidth = 2.6 * s;
  ctx.beginPath();
  ctx.ellipse(0, 1.5 * s, r, r * 0.60, 0, 0, TAU);
  ctx.stroke();

  ctx.restore();
}

// 4. Entertainment Props: Cat Wand (逗猫棒) & Cardboard Box (空纸箱)
export function drawProps(ctx, props, fromNorm, scale, time) {
  const s = max(0.6, min(1.12, scale * 0.92));
  for (const pr of props) {
    const pos = fromNorm(pr.nx, pr.ny);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (pr.kind === 'box') {
      // 2.5D Open Kraft Cardboard Box
      softShadow(ctx, -6 * s, 14 * s, 42 * s, 16 * s, 0.40, -0.05);
      // Back interior
      ctx.fillStyle = '#b48758';
      ctx.beginPath();
      ctx.moveTo(-26 * s, -8 * s); ctx.lineTo(0, -18 * s);
      ctx.lineTo(26 * s, -8 * s); ctx.lineTo(0, 2 * s);
      ctx.closePath();
      ctx.fill();
      // Left front wall
      ctx.fillStyle = '#d9ae7c';
      ctx.beginPath();
      ctx.moveTo(-26 * s, -8 * s); ctx.lineTo(0, 2 * s);
      ctx.lineTo(0, 22 * s); ctx.lineTo(-26 * s, 12 * s);
      ctx.closePath();
      ctx.fill();
      // Right front wall
      ctx.fillStyle = '#cca06e';
      ctx.beginPath();
      ctx.moveTo(0, 2 * s); ctx.lineTo(26 * s, -8 * s);
      ctx.lineTo(26 * s, 12 * s); ctx.lineTo(0, 22 * s);
      ctx.closePath();
      ctx.fill();
      // Open folded flaps
      ctx.fillStyle = '#e5be90';
      ctx.beginPath();
      ctx.moveTo(-26 * s, -8 * s); ctx.lineTo(-34 * s, -1 * s);
      ctx.lineTo(-8 * s, 9 * s); ctx.lineTo(0, 2 * s);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(26 * s, -8 * s); ctx.lineTo(34 * s, -1 * s);
      ctx.lineTo(8 * s, 9 * s); ctx.lineTo(0, 2 * s);
      ctx.closePath();
      ctx.fill();
      // Outer contour
      ctx.strokeStyle = FAC_OUTLINE;
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.moveTo(0, -18 * s); ctx.lineTo(26 * s, -8 * s); ctx.lineTo(34 * s, -1 * s);
      ctx.lineTo(26 * s, 3 * s); ctx.lineTo(26 * s, 12 * s); ctx.lineTo(0, 22 * s);
      ctx.lineTo(-26 * s, 12 * s); ctx.lineTo(-26 * s, 3 * s); ctx.lineTo(-34 * s, -1 * s);
      ctx.lineTo(-26 * s, -8 * s);
      ctx.closePath();
      ctx.stroke();
    } else if (pr.kind === 'wand') {
      // Bouncy Cat Teaser Wand (逗猫棒)
      const wag = sin(time * 7.5 + pr.createdAt * 0.01);
      softShadow(ctx, -3 * s, 12 * s, 26 * s, 9 * s, 0.34);
      // Stick
      ctx.strokeStyle = '#c58f5a';
      ctx.lineWidth = 4 * s;
      ctx.beginPath();
      ctx.moveTo(-24 * s, 10 * s);
      ctx.lineTo(10 * s, -18 * s);
      ctx.stroke();
      // Dangling string
      const tipX = 10 * s + wag * 12 * s;
      const tipY = 2 * s + Math.abs(wag) * 4 * s;
      ctx.strokeStyle = 'rgba(130, 102, 78, 0.65)';
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(10 * s, -18 * s);
      ctx.quadraticCurveTo(14 * s, -6 * s, tipX, tipY);
      ctx.stroke();
      // Fluffy pink pom-pom + tiny feathers
      ctx.fillStyle = '#f8a5b5';
      ctx.beginPath();
      ctx.arc(tipX, tipY, 8 * s, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = FAC_OUTLINE;
      ctx.lineWidth = 2 * s;
      ctx.stroke();
      ctx.fillStyle = '#ffe588';
      ctx.beginPath();
      ctx.ellipse(tipX + 6 * s, tipY + 5 * s, 5 * s, 2.6 * s, 0.5, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}

// 5. Emote Bubbles (？ / 💢 / 💦 / 🎉 / 👀)
export function drawEmoteBubble(ctx, x, y, icon, age, scale) {
  if (age < 0 || age > 1.8) return;
  const s = max(0.7, min(1.15, scale));
  const pop = age < 0.16 ? age / 0.16 : 1;
  const fade = age > 1.35 ? clamp(1 - (age - 1.35) / 0.45, 0, 1) : 1;
  const rise = min(14 * s, age * 14 * s);

  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(x + 22 * s, y - 10 * s - rise);
  ctx.scale(pop, pop);

  ctx.fillStyle = '#fffdf8';
  ctx.strokeStyle = 'rgba(104, 74, 48, 0.72)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 14 * s, 0, TAU);
  ctx.fill();
  ctx.stroke();

  ctx.font = `700 ${Math.round(14 * s)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(icon, 0, 1);
  ctx.restore();
}

// 6. Soundwave Rings (喵叫/嘎叫干扰音波)
export function drawSoundwaves(ctx, waves, nowSec, scale) {
  for (let i = waves.length - 1; i >= 0; i--) {
    const w = waves[i];
    const age = nowSec - w.t;
    if (age > 0.95) { waves.splice(i, 1); continue; }
    const p = age / 0.95;
    ctx.save();
    ctx.globalAlpha = (1 - p) * 0.75;
    ctx.strokeStyle = w.kind === 'croak' ? '#96bd4e' : w.kind === 'quack' ? '#f2b84b' : '#ee866a';
    ctx.lineWidth = (3.2 - p * 1.8) * max(0.7, scale);
    for (let ring = 0; ring < 2; ring++) {
      const rp = clamp(p - ring * 0.16, 0, 1);
      if (rp <= 0) continue;
      ctx.beginPath();
      ctx.ellipse(w.x, w.y - 16 * scale, (26 + rp * 145) * scale, (16 + rp * 82) * scale, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// 7. Goal Confetti Celebration
const CONFETTI_COLORS = ['#f48b71', '#ffd35c', '#6cd3b0', '#7cc2f2', '#f7a5c8'];
export function spawnConfetti(list, x, y) {
  for (let i = 0; i < 36; i++) {
    const a = Math.random() * TAU;
    const spd = 90 + Math.random() * 210;
    list.push({
      x, y,
      vx: cos(a) * spd,
      vy: sin(a) * spd - 120,
      rot: Math.random() * TAU,
      vr: (Math.random() - 0.5) * 12,
      size: 5 + Math.random() * 5,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      life: 1.6 + Math.random() * 0.8
    });
  }
}

export function updateAndDrawConfetti(ctx, list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life -= dt;
    if (p.life <= 0) { list.splice(i, 1); continue; }
    p.vy += 320 * dt;
    p.vx *= Math.exp(-1.5 * dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    ctx.save();
    ctx.globalAlpha = clamp(p.life * 1.2, 0, 1);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
    ctx.restore();
  }
}

import {TAU, clamp} from '../engine/math.js';
const {sin, cos, min, max, hypot} = Math;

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
  const halfW = 62 * s;
  const depth = 24 * s;
  return {
    x, y, halfW, depth, scale: s,
    // Ball scores when it enters the goal mouth from above
    minX: x - halfW + 8 * s,
    maxX: x + halfW - 8 * s,
    minY: y - depth * 0.85,
    maxY: y + depth * 0.85
  };
}

export function isBallInGoal(goal, toy) {
  if (!goal || !toy) return false;
  return toy.x >= goal.minX && toy.x <= goal.maxX && toy.y >= goal.minY && toy.y <= goal.maxY;
}

export function drawGoal(ctx, goal, flashT = 0) {
  const {x, y, halfW, depth, scale: s} = goal;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Feathered soft ground shadow
  softShadow(ctx, x - 4 * s, y + 6 * s, halfW * 1.18, depth * 1.15, 0.38);

  // Subtle pastel green goal crease semicircle in front of the mouth (facing up)
  ctx.fillStyle = flashT > 0 ? `rgba(128, 224, 168, ${0.28 + flashT * 0.35})` : 'rgba(156, 206, 152, 0.22)';
  ctx.beginPath();
  ctx.ellipse(x, y - depth * 0.55, halfW * 0.96, depth * 0.95, 0, Math.PI, TAU);
  ctx.closePath();
  ctx.fill();

  const xL = x - halfW;
  const xR = x + halfW;
  const yFront = y - depth * 0.55;
  const yBack = y + depth * 0.55;
  const hPost = 30 * s;

  // Back & side woven net fill
  ctx.fillStyle = 'rgba(255, 252, 245, 0.50)';
  ctx.beginPath();
  ctx.moveTo(xL, yFront - hPost);
  ctx.lineTo(xR, yFront - hPost);
  ctx.lineTo(xR - 6 * s, yBack - hPost * 0.45);
  ctx.lineTo(xR - 6 * s, yBack);
  ctx.lineTo(xL + 6 * s, yBack);
  ctx.lineTo(xL + 6 * s, yBack - hPost * 0.45);
  ctx.closePath();
  ctx.fill();

  // Delicate woven net mesh lines
  ctx.strokeStyle = 'rgba(130, 112, 96, 0.32)';
  ctx.lineWidth = 1.2;
  for (let i = 1; i <= 7; i++) {
    const t = i / 8;
    const fx = xL + (xR - xL) * t;
    const bx = (xL + 6 * s) + (xR - xL - 12 * s) * t;
    ctx.beginPath();
    ctx.moveTo(fx, yFront - hPost);
    ctx.lineTo(bx, yBack - hPost * 0.45);
    ctx.lineTo(bx, yBack);
    ctx.stroke();
  }
  for (let j = 1; j <= 3; j++) {
    const u = j / 4;
    const ny = yFront - hPost + (yBack - (yFront - hPost)) * u;
    ctx.beginPath();
    ctx.moveTo(xL + 6 * s * u, ny);
    ctx.lineTo(xR - 6 * s * u, ny);
    ctx.stroke();
  }

  // White-pipe 2.5D goal frame with ~half-cat outer contour
  const drawFrame = () => {
    ctx.beginPath();
    // Back base & rear supports
    ctx.moveTo(xL, yFront);
    ctx.lineTo(xL + 6 * s, yBack);
    ctx.lineTo(xR - 6 * s, yBack);
    ctx.lineTo(xR, yFront);
    // Front posts & crossbar
    ctx.moveTo(xL, yFront);
    ctx.lineTo(xL, yFront - hPost);
    ctx.lineTo(xR, yFront - hPost);
    ctx.lineTo(xR, yFront);
    // Top side braces
    ctx.moveTo(xL, yFront - hPost);
    ctx.lineTo(xL + 6 * s, yBack - hPost * 0.45);
    ctx.lineTo(xL + 6 * s, yBack);
    ctx.moveTo(xR, yFront - hPost);
    ctx.lineTo(xR - 6 * s, yBack - hPost * 0.45);
    ctx.lineTo(xR - 6 * s, yBack);
  };
  ctx.strokeStyle = FAC_OUTLINE;
  ctx.lineWidth = 6.2 * s;
  drawFrame();
  ctx.stroke();
  ctx.strokeStyle = '#fffdf8';
  ctx.lineWidth = 3.6 * s;
  drawFrame();
  ctx.stroke();

  ctx.restore();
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
    ctx.strokeStyle = w.kind === 'quack' ? '#f2b84b' : '#ee866a';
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

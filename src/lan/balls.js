import {TAU, clamp} from '../engine/math.js';
import {drawTennisBall} from '../toys/tennis-draw.js';
const {sin, cos} = Math;

// Yarn ball has the highest friction (dragMul: 1.0) and baseline inertia (1.0);
// all other balls scale upward with lower rolling drag and higher momentum.
export const BALL_TYPES = {
  yarn: {
    id: 'yarn',
    label: '毛线球',
    desc: '猫咪超爱，阻力最大易停下',
    interestMul: 1.48,
    speedMul: 0.88,
    bounce: 0.72,
    dragMul: 1.0,
    inertia: 1.0,
    zigzag: 0
  },
  soccer: {
    id: 'soccer',
    label: '足球',
    desc: '经典均衡滚远弹跳',
    interestMul: 1.0,
    speedMul: 1.0,
    bounce: 0.80,
    dragMul: 0.78,
    inertia: 1.12,
    zigzag: 0
  },
  tennis: {
    id: 'tennis',
    label: '网球',
    desc: '轻快高弹，更吸猫',
    interestMul: 1.22,
    speedMul: 1.08,
    bounce: 0.86,
    dragMul: 0.72,
    inertia: 1.16,
    zigzag: 0
  },
  bouncy: {
    id: 'bouncy',
    label: '彩色弹球',
    desc: '低阻超强弹跳与随机变向',
    interestMul: 1.30,
    speedMul: 1.16,
    bounce: 0.92,
    dragMul: 0.62,
    inertia: 1.22,
    zigzag: 0.36
  },
  baseball: {
    id: 'baseball',
    label: '棒球',
    desc: '大惯性低阻力，直球滑行最远',
    interestMul: 1.08,
    speedMul: 1.28,
    bounce: 0.76,
    dragMul: 0.54,
    inertia: 1.32,
    zigzag: 0
  }
};

export const BALL_TYPE_IDS = Object.keys(BALL_TYPES);

const BOUNCY_COLORS = [
  {main: '#ff7d97', light: '#ffd4de', outline: '#8b5763'},
  {main: '#5ec4f2', light: '#d6f2ff', outline: '#4d7385'},
  {main: '#ffd052', light: '#fff4c7', outline: '#8a7542'},
  {main: '#66d6a3', light: '#d4faea', outline: '#4b7b65'},
  {main: '#b689f4', light: '#eadcff', outline: '#6d588a'}
];

export function pickRandomBall(prevType = null) {
  const pool = BALL_TYPE_IDS.filter(id => id !== prevType);
  const ballType = pool[Math.floor(Math.random() * pool.length)] || 'soccer';
  const colorIdx = Math.floor(Math.random() * BOUNCY_COLORS.length);
  return {ballType, colorIdx};
}

export function getBallSpec(ballType) {
  return BALL_TYPES[ballType] || BALL_TYPES.soccer;
}

const R = 20.5;

function drawSoccerBall(c, x, y, scale, spin) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);

  // Soft blue-gray outer contour
  c.fillStyle = '#5d6b7a';
  c.beginPath(); c.arc(0, 0, R + 2.4, 0, TAU); c.fill();

  c.beginPath(); c.arc(0, 0, R, 0, TAU); c.clip();
  c.fillStyle = '#f6f9fc';
  c.fillRect(-R, -R, R * 2, R * 2);

  c.save();
  c.rotate(spin);
  // Center pentagon
  const drawPoly = (px, py, r, sides, rot = 0) => {
    c.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i * TAU) / sides;
      const vx = px + cos(a) * r, vy = py + sin(a) * r;
      if (i === 0) c.moveTo(vx, vy); else c.lineTo(vx, vy);
    }
    c.closePath();
    c.fill();
  };
  c.fillStyle = '#6c8096';
  drawPoly(0, 0, 7.2, 5, -Math.PI / 2);

  // Outer 5 pentagon patches + connecting seam lines
  c.strokeStyle = 'rgba(98, 118, 138, 0.48)';
  c.lineWidth = 1.4;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * TAU) / 5;
    c.beginPath();
    c.moveTo(cos(a) * 7, sin(a) * 7);
    c.lineTo(cos(a) * 18.5, sin(a) * 18.5);
    c.stroke();
    drawPoly(cos(a) * 19.5, sin(a) * 19.5, 6.8, 5, a + Math.PI);
  }
  c.restore();

  // Spherical shading
  const g = c.createRadialGradient(-7, -8, 2, 0, 0, R);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
  g.addColorStop(0.6, 'rgba(255, 255, 255, 0)');
  g.addColorStop(1, 'rgba(72, 92, 114, 0.28)');
  c.fillStyle = g;
  c.fillRect(-R, -R, R * 2, R * 2);
  c.restore();
}

function drawBaseball(c, x, y, scale, spin) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);

  c.fillStyle = '#7b6c63';
  c.beginPath(); c.arc(0, 0, R + 2.3, 0, TAU); c.fill();

  c.beginPath(); c.arc(0, 0, R, 0, TAU); c.clip();
  c.fillStyle = '#fcf8f0';
  c.fillRect(-R, -R, R * 2, R * 2);

  c.save();
  c.rotate(spin);
  c.strokeStyle = '#d85552';
  c.lineWidth = 2.0;
  c.lineCap = 'round';
  // Left & right curved red seams
  for (const side of [-1, 1]) {
    c.beginPath();
    c.moveTo(side * 14, -17);
    c.quadraticCurveTo(side * 4, 0, side * 14, 17);
    c.stroke();
    // Little stitch ticks along seam
    c.lineWidth = 1.4;
    for (let k = -3; k <= 3; k++) {
      const sy = k * 4.4;
      const sx = side * (9.2 + (k * k) * 0.42);
      c.beginPath();
      c.moveTo(sx - 2.2, sy - 1.2);
      c.lineTo(sx + 2.2, sy + 1.2);
      c.stroke();
    }
    c.lineWidth = 2.0;
  }
  c.restore();

  const g = c.createRadialGradient(-7, -8, 2, 0, 0, R);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
  g.addColorStop(0.65, 'rgba(255, 255, 255, 0)');
  g.addColorStop(1, 'rgba(92, 72, 56, 0.28)');
  c.fillStyle = g;
  c.fillRect(-R, -R, R * 2, R * 2);
  c.restore();
}

export function drawYarnBall(c, x, y, scale, spin, looseEnd = true) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);

  if (looseEnd) {
    c.strokeStyle = '#db7c88';
    c.lineWidth = 2.4;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-14, 12);
    c.bezierCurveTo(-26, 18, -22, 26, -34, 22);
    c.stroke();
  }

  c.fillStyle = '#8b5c62';
  c.beginPath(); c.arc(0, 0, R + 2.3, 0, TAU); c.fill();

  c.beginPath(); c.arc(0, 0, R, 0, TAU); c.clip();
  c.fillStyle = '#f49ca6';
  c.fillRect(-R, -R, R * 2, R * 2);

  c.save();
  c.rotate(spin);
  c.strokeStyle = 'rgba(148, 72, 84, 0.42)';
  c.lineWidth = 2.0;
  for (let i = -2; i <= 2; i++) {
    c.beginPath();
    c.arc(i * 6, -6, 18, 0.2, 2.5);
    c.stroke();
  }
  c.strokeStyle = 'rgba(255, 232, 236, 0.55)';
  c.lineWidth = 1.6;
  for (let i = -1; i <= 1; i++) {
    c.beginPath();
    c.arc(-8 + i * 7, 10, 17, -1.8, -0.1);
    c.stroke();
  }
  c.restore();

  const g = c.createRadialGradient(-7, -8, 2, 0, 0, R);
  g.addColorStop(0, 'rgba(255, 240, 244, 0.42)');
  g.addColorStop(0.6, 'rgba(255, 240, 244, 0)');
  g.addColorStop(1, 'rgba(116, 48, 58, 0.28)');
  c.fillStyle = g;
  c.fillRect(-R, -R, R * 2, R * 2);
  c.restore();
}

function drawBouncyBall(c, x, y, scale, spin, colorIdx = 0) {
  const pal = BOUNCY_COLORS[Math.abs(colorIdx | 0) % BOUNCY_COLORS.length];
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);

  c.fillStyle = pal.outline;
  c.beginPath(); c.arc(0, 0, R + 2.2, 0, TAU); c.fill();

  c.beginPath(); c.arc(0, 0, R, 0, TAU); c.clip();
  const base = c.createRadialGradient(-6, -7, 2, 0, 0, R);
  base.addColorStop(0, pal.light);
  base.addColorStop(0.55, pal.main);
  base.addColorStop(1, pal.outline);
  c.fillStyle = base;
  c.fillRect(-R, -R, R * 2, R * 2);

  // Swirly candy stripe inside the marble
  c.save();
  c.rotate(spin);
  c.strokeStyle = 'rgba(255, 255, 255, 0.52)';
  c.lineWidth = 4.2;
  c.lineCap = 'round';
  c.beginPath();
  c.arc(0, 0, 12, -0.6, 1.5);
  c.stroke();
  c.beginPath();
  c.arc(0, 0, 12, 2.5, 4.3);
  c.stroke();
  c.restore();

  // Glossy specular highlight
  c.fillStyle = 'rgba(255, 255, 255, 0.78)';
  c.beginPath();
  c.ellipse(-7, -8, 6.2, 3.6, -0.6, 0, TAU);
  c.fill();
  c.restore();
}

export function drawArenaBall(ctx, x, y, scale, spin = 0, ballType = 'soccer', colorIdx = 0) {
  if (ballType === 'tennis') {
    drawTennisBall(ctx, x, y, scale, spin);
  } else if (ballType === 'baseball') {
    drawBaseball(ctx, x, y, scale, spin);
  } else if (ballType === 'yarn') {
    drawYarnBall(ctx, x, y, scale, spin);
  } else if (ballType === 'bouncy') {
    drawBouncyBall(ctx, x, y, scale, spin, colorIdx);
  } else {
    drawSoccerBall(ctx, x, y, scale, spin);
  }
}

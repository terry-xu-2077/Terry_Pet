import { OUTLINE_R_MODEL } from '../engine/render/surface.js';
import { TAU } from '../engine/math.js';

const radius = 20.5;
// The two visible halves of the white seam turn with the felt (lazily built so Node tests can import safely).
let seam = null;
function getSeam() {
  if (!seam) seam = new Path2D('M-18 -16 C-3 -10 -3 10 -18 16 M18 -16 C3 -10 3 10 18 16');
  return seam;
}
const nap = Array.from({length: 145}, (_, i) => {
  const a = i * 2.399963, r = radius * Math.sqrt((i + 0.5) / 145);
  return {x: Math.cos(a) * r, y: Math.sin(a) * r, light: i % 2};
});

export function drawTennisBall(c, x, y, scale, spin = 0) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.fillStyle = '#66755d';
  c.beginPath();
  c.arc(0, 0, radius + OUTLINE_R_MODEL * 0.72, 0, TAU);
  c.fill();
  c.beginPath();
  c.arc(0, 0, radius, 0, TAU);
  c.clip();

  c.fillStyle = '#c1dc38';
  c.fillRect(-21, -21, 42, 42);
  c.save();
  c.rotate(spin - 0.58);
  for (const fiber of nap) {
    c.fillStyle = fiber.light ? '#ffffbf64' : '#64832740';
    c.fillRect(fiber.x, fiber.y, 0.8, 1.1);
  }
  const s = getSeam();
  c.lineWidth = 5;
  c.strokeStyle = '#6f8c2780';
  c.stroke(s);
  c.lineWidth = 3.6;
  c.strokeStyle = '#ffffef';
  c.stroke(s);
  c.restore();

  // Light stays fixed as the ball rolls.
  const light = c.createRadialGradient(-7, -8, 2, 0, 0, radius);
  light.addColorStop(0, '#ffffa885');
  light.addColorStop(0.52, '#efff6d16');
  light.addColorStop(0.84, '#789e252c');
  light.addColorStop(1, '#52661666');
  c.fillStyle = light;
  c.fillRect(-21, -21, 42, 42);
  c.restore();
}

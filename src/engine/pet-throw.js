const swipeWindow = 120;
const minSpeed = 150 / (swipeWindow / 1000);

export function createPetThrow() {
  const points = [];

  function sample(x, y, time) {
    points.push({x,y,time});
    // Keep one older point so the start of the measurement can be interpolated.
    while (points.length > 2 && points[1].time <= time - swipeWindow) points.shift();
  }

  function release(time, scale = 1) {
    const last = points.at(-1);
    const start = Math.max(points[0]?.time, time - swipeWindow);
    const elapsed = time - start;
    const moved = points.findLastIndex((point, i) => i > 0 &&
      (point.x !== points[i-1].x || point.y !== points[i-1].y));
    if (elapsed <= 0 || moved < 1 || time - points[moved].time > 65) return null;
    const first = points[0], next = points[1];
    const fraction = start > first.time ? (start - first.time) / (next.time - first.time) : 0;
    const dx = last.x - first.x - (next.x - first.x) * fraction;
    const dy = last.y - first.y - (next.y - first.y) * fraction;
    const distance = Math.hypot(dx, dy) / scale;
    if (distance < 40 || distance * 1000 < minSpeed * elapsed) return null;
    return {vx: dx * 1000 / elapsed, vy: dy * 1000 / elapsed};
  }

  return {sample, release, reset() { points.length = 0; }};
}

export {pursuitSpeed as desktopYarnPursuit, createBallPlay as createDesktopYarnPlay,
  moveAerial as moveDesktopYarnAerial, ballPlayPose as desktopYarnPose} from '../behavior/play.js';

export function desktopYarnBounds(display, fallbackScale = 1) {
  const {workLeft = display.left, workTop = display.top, workRight = display.right,
    workBottom = display.bottom, scale = fallbackScale} = display;
  const margin = Math.min(28 * scale, (workBottom - workTop) * 0.22, (workRight - workLeft) / 3);
  return {leftX: workLeft, width: workRight - workLeft, topY: workTop + margin,
    bottomY: workBottom - margin, ballMargin: margin};
}

// Open any display edge that shares a passable border with another display
// (same adjacency rule as pet screen crossing).
export function desktopYarnOpenEdges(display, displays, x, y) {
  if (!displays || displays.length < 2) return null;
  let left = false, right = false, top = false, bottom = false;
  for (const other of displays) {
    if (other === display) continue;
    const lowY = Math.max(display.top, other.top);
    const highY = Math.min(display.bottom, other.bottom) - 1;
    if (lowY <= highY && y >= lowY && y <= highY) {
      if (other.right === display.left) left = true;
      if (other.left === display.right) right = true;
    }
    const lowX = Math.max(display.left, other.left);
    const highX = Math.min(display.right, other.right) - 1;
    if (lowX <= highX && x >= lowX && x <= highX) {
      if (other.bottom === display.top) top = true;
      if (other.top === display.bottom) bottom = true;
    }
  }
  return left || right || top || bottom ? {left, right, top, bottom} : null;
}

export {pursuitSpeed as desktopYarnPursuit, createBallPlay as createDesktopYarnPlay,
  moveAerial as moveDesktopYarnAerial, ballPlayPose as desktopYarnPose} from '../behavior/play.js';

export function desktopYarnBounds(display, fallbackScale = 1) {
  const {workLeft = display.left, workTop = display.top, workRight = display.right,
    workBottom = display.bottom, scale = fallbackScale} = display;
  const margin = Math.min(28 * scale, (workBottom - workTop) * 0.22, (workRight - workLeft) / 3);
  return {leftX: workLeft, width: workRight - workLeft, topY: workTop + margin,
    bottomY: workBottom - margin, ballMargin: margin};
}

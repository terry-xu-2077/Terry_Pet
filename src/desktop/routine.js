const LONELINESS_SECONDS = 48;
const CURSOR_TIME_NEAR = 11;
const CURSOR_TIME_PURSUE = 18;

export function createDesktopRoutine(random = Math.random) {
  let activity = 'rest';
  let remaining = 2;
  let loneliness = 0;
  let mouseInterest = 0;
  let lazy = 0.5;

  function rest(seconds) {
    activity = 'rest';
    remaining = seconds;
  }

  function advance(dt, {nearCursor = false, arrived = false, performing = false} = {}) {
    if (activity === 'mouse') {
      mouseInterest = Math.max(0, mouseInterest - dt / (nearCursor ? CURSOR_TIME_NEAR : CURSOR_TIME_PURSUE));
      if (mouseInterest === 0) rest(3);
      return activity;
    }

    loneliness = Math.min(1, loneliness + dt / LONELINESS_SECONDS);
    if (loneliness === 1) {
      loneliness = 0;
      mouseInterest = 1;
      activity = 'mouse';
      return activity;
    }

    if (performing && activity === 'rest') return activity;
    remaining -= dt;
    if (activity === 'rest' && remaining <= 0) {
      activity = 'wander';
      remaining = 8;
    } else if (activity === 'wander' && (arrived || remaining <= 0)) {
      rest((3 + random() * 5) * (0.72 + 0.56 * lazy));
    }
    return activity;
  }

  function setDown() {
    mouseInterest = 0;
    loneliness = 0;
    rest(5);
  }

  function setPersonality(personality) {
    lazy = personality.lazy;
  }

  return {advance, setDown, setPersonality};
}

import {clinginess} from '../engine/clingy.js';

const LONELINESS_SECONDS = 48;

export function createDesktopRoutine(random = Math.random) {
  let activity = 'rest';
  let remaining = 2;
  let loneliness = 0;
  let mouseInterest = 0;
  let lazy = 0.5;
  let cling = 0.5;
  let mouseSpan = 30;
  let loneSeconds = LONELINESS_SECONDS;

  function rest(seconds) {
    activity = 'rest';
    remaining = seconds;
  }

  function advance(dt, {arrived = false, performing = false, activityRate = 1, allow = () => true, driven = () => false} = {}) {
    if (activity === 'mouse') {
      mouseInterest = Math.max(0, mouseInterest - dt / mouseSpan);
      if (mouseInterest === 0) rest(3);
      return activity;
    }

    loneliness = Math.min(1, loneliness + dt / loneSeconds);
    if (driven('mouse') ? allow('mouse') : loneliness === 1) {
      loneliness = 0;
      if (!driven('mouse') && !allow('mouse')) return activity;
      mouseInterest = 1;
      // Random 10-60s of mouse interest; clingier pets lean towards the long end.
      mouseSpan = 10 + 50 * Math.min(1, Math.max(0, random() * 0.6 + cling * 0.4 + (cling - 0.5) * 0.3));
      activity = 'mouse';
      return activity;
    }

    if (performing && activity === 'rest') return activity;
    remaining -= activity === 'rest' ? dt * activityRate : dt;
    if (activity === 'rest' && (driven('wander') ? allow('wander') : remaining <= 0)) {
      if (!driven('wander') && !allow('wander')) { rest(3); return activity; }
      activity = 'wander';
      remaining = 8;
    } else if (activity === 'wander' && (arrived || remaining <= 0)) {
      rest(driven('wander') ? 0 : (3 + random() * 5) * (0.72 + 0.56 * lazy));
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
    cling = clinginess(personality);
    // Very attached pets return after short excursions even without keyboard activity.
    loneSeconds = LONELINESS_SECONDS * (1.05 - 0.55 * cling) * (1 - 0.8 * cling ** 5);
  }

  function startWalk() {
    activity = 'wander';
    remaining = 8;
  }

  return {advance, setDown, setPersonality, startWalk,
    inspect:() => ({activity,untilMouse:(1-loneliness)*loneSeconds})};
}

import {clamp} from '../engine/math.js';
import {readBall, scoreBall} from './ball.js';

// One per pet. A scene supplies facts, owns its clock and executes the chosen intent.
export function createBrain(memory) {
  const scores = {};
  const state = {intent: 'idle', since: 0, scores, reason: 'idle', target: null, eta: null};
  let next = 0, noticed, wasIncoming = false, wasEngaged, wasWorking, wasTired, wasNearby;
  let lastCue, reported = false;

  function feedback(result) {
    if (reported || state.intent === 'idle') return;
    reported = true;
    memory?.record?.({intent:state.intent, result, since:state.since});
  }

  function select(intent, time, reason, target = null) {
    if (intent !== state.intent) {
      feedback(intent === 'idle' ? reason : 'switched');
      reported = false;
      state.since = time;
      state.intent = intent;
    }
    state.target = target;
    state.reason = reason;
    return state;
  }

  function decide(facts) {
    const {time, actor, toy, scale, traits, engaged, nearby, cue, working = false,
      blocked = false, committed = false, cling = 0, nearOwner = false} = facts;
    if (blocked) {
      noticed = undefined;
      wasIncoming = wasEngaged = wasWorking = false;
      state.eta = null;
      next = 0;
      for (const name in scores) scores[name] = 0;
      return select('idle', time, 'blocked');
    }
    if (committed) {
      next = 0;
      // The actor has already reacted to this ball. Keep tracking through recovery.
      noticed ??= time;
      state.eta = null;
      state.reason = 'committed';
      return state;
    }
    const ball = nearby ? readBall(actor, toy, scale, traits.agility) : null;
    const incoming = Boolean(ball?.incoming);
    const fresh = cue != null && cue !== lastCue;
    if (fresh) lastCue = cue;
    state.eta = incoming ? ball.eta : null;
    if (state.intent === 'evade' && time - state.since < 0.52) return state;
    const urgent = fresh || incoming !== wasIncoming || engaged !== wasEngaged ||
      working !== wasWorking || actor.runTired !== wasTired || nearby !== wasNearby;
    if (!urgent && time < next) return state;
    wasIncoming = incoming;
    wasNearby = nearby;
    wasEngaged = engaged;
    wasWorking = working;
    wasTired = actor.runTired;
    next = time + (incoming ? 0.05 : 0.20);

    const moving = Boolean(ball);
    if (!moving) noticed = undefined;
    else if (fresh || noticed == null) noticed = time;
    const delay = (noticed ?? time) + (ball?.delay ?? 0) - time;
    const reacting = moving && delay > 0;
    if (reacting) next = Math.min(next, time + delay);
    scores.idle = 0.25;
    const escape = scoreBall(scores, ball, facts, reacting);
    scores.accompany = working ? 0.04 + 0.96 * cling ** 1.5 + (nearOwner ? 0.26 : 0) : 0;

    let best = 'idle';
    for (const name in scores) {
      if (!scores[name]) continue;
      if (memory && name !== 'idle') scores[name] += clamp(memory.preference?.(name) ?? 0, -0.08, 0.08);
      if (scores[name] > scores[best]) best = name;
    }
    const current = state.intent;
    if (!urgent && state.reason !== 'reacting' && scores[current] && best !== current && current !== 'idle' &&
        (time - state.since < 0.14 || scores[best] < scores[current] + 0.06)) return state;
    return select(best, time, best === 'watch' && reacting ? 'reacting' : best,
      best === 'evade' ? escape : null);
  }
  return {decide, state, feedback};
}

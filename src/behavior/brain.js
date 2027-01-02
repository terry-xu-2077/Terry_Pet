import {behaviorGraph, readParameters} from './graph.js';
import {clamp} from '../engine/math.js';
import {companionIntents} from './companionship.js';
import {scoreActivities} from './activities.js';
import {readBall, scoreBall} from './ball.js';

// One per pet. A scene supplies facts, owns its clock and executes the chosen intent.
export function createBrain(memory, graph = behaviorGraph, random = Math.random, gate = graph.createGate(random)) {
  const scores = {}, candidates = {};
  const state = {intent: 'idle', since: 0, scores, reason: 'idle', target: null, eta: null};
  let next = 0, noticed, wasIncoming = false, wasEngaged, wasWorking, wasTired, wasNearby;
  let wasResting = false, wasInvited = false, wasSocialActive = false, wasExploring = false, wasHungry = false;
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
      gate.commit(intent,time);
    }
    state.target = target;
    state.reason = reason;
    return state;
  }

  function decide(facts) {
    const {time, actor, toy, scale, traits, engaged, nearby, cue, working = false,
      blocked = false, committed = false, cling = 0, nearOwner = false,
      rest = null, social = null, explore = null, care = null} = facts;
    if (blocked) {
      gate.reset();
      noticed = undefined;
      wasIncoming = wasEngaged = wasWorking = wasResting = wasInvited = wasSocialActive = wasExploring = wasHungry = false;
      state.eta = null;
      next = 0;
      for (const name in scores) scores[name] = candidates[name] = 0;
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
    const resting = Boolean(rest?.active);
    const invited = Boolean(social?.invited);
    const socialActive = Boolean(social?.active);
    const exploring = Boolean(explore?.active);
    const hungry = Boolean(care?.canBeg && care.hunger <= graph.begLimit);
    const ecology = facts.companions?.scores;
    const changed = Boolean(facts.antic) !== Boolean(candidates.antic) || (state.intent === 'forage' && !facts.foraging?.score) ||
      Boolean(ecology?.retreat && !incoming && !working) !== Boolean(candidates.retreat) ||
      (companionIntents.includes(state.intent) && !ecology?.[state.intent]);
    const urgent = changed || fresh || incoming !== wasIncoming || engaged !== wasEngaged ||
      working !== wasWorking || actor.runTired !== wasTired || nearby !== wasNearby ||
      resting !== wasResting || Boolean(rest?.enter) || Boolean(rest?.wake) ||
      invited !== wasInvited || socialActive !== wasSocialActive || exploring !== wasExploring ||
      hungry !== wasHungry;
    if (!urgent && time < next) return state;
    wasIncoming = incoming;
    wasNearby = nearby;
    wasEngaged = engaged;
    wasWorking = working;
    wasTired = actor.runTired;
    wasResting = resting;
    wasInvited = invited;
    wasSocialActive = socialActive;
    wasExploring = exploring;
    wasHungry = hungry;
    next = time + (incoming ? 0.05 : 0.20);

    const moving = Boolean(ball);
    if (!moving) noticed = undefined;
    else if (fresh || noticed == null) noticed = time;
    const delay = (noticed ?? time) + (ball?.delay ?? 0) - time;
    const reacting = moving && delay > 0;
    if (reacting) next = Math.min(next, time + delay);
    scores.idle = 0.25;
    const escape = scoreBall(scores, ball, facts, reacting);
    const affinityBoost = care && Number.isFinite(care.affinity) ? 0.08 * clamp(care.affinity) : 0;
    scores.accompany = working ? 0.04 + 0.96 * cling ** 1.5 + (nearOwner ? 0.26 : 0) + affinityBoost : 0;
    scoreActivities(scores, facts, graph.begLimit);
    scores.forage = incoming || working ? 0 : (facts.foraging?.score ?? 0) * (facts.activityRate ?? 1);
    if (scores.explore) scores.explore *= facts.activityRate ?? 1;
    for (const intent of companionIntents) {
      scores[intent] = incoming || working ? 0 : ecology?.[intent] ?? 0;
    }

    scores.antic = facts.antic && !incoming && !working && !ecology?.retreat && !resting ? 1.45 : 0;
    // An event wired from another decision reads its eligibility before weighting or sampling.
    Object.assign(candidates,scores);
    const params = readParameters(facts);
    params.candidates = candidates;
    gate.advance(time,params);
    let best = 'idle';
    for (const name in scores) {
      if (!scores[name]) { gate.leave(name); continue; }
      const weight = gate.test(name,params,time,{continuous:true,current:name === state.intent});
      if (memory && name !== 'idle' && weight) scores[name] += clamp(memory.preference?.(name) ?? 0, -0.08, 0.08);
      scores[name] *= weight;
      if (scores[name] > scores[best]) best = name;
    }
    const current = state.intent;
    if (!urgent && state.reason !== 'reacting' && scores[current] && best !== current && current !== 'idle' &&
        (time - state.since < 0.14 || scores[best] < scores[current] + 0.06)) return state;
    const reason = best === 'watch' && reacting ? 'reacting' :
      best === 'rest' && (rest?.active || rest?.enter) ? 'sleep' :
      best === 'social' && social?.invited ? 'greet' :
      best === 'beg' ? 'hungry' : best;
    return select(best, time, reason, best === 'evade' ? escape : null);
  }
  return {decide, state, feedback, candidates};
}

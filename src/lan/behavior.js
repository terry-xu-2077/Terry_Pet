import {createBrain} from '../behavior/brain.js';
import {createYarnCue, createYarnInterest} from '../behavior/interest.js';
import {pursuitSpeed} from '../behavior/play.js';
import {clamp} from '../engine/math.js';
import {petClearance} from '../playground/social.js';
import {yarnNoticeRadius} from '../toys/yarn-play.js';

// Arena scene adapter: translates pitch state, ball types, teammates, and facilities
// into shared brain facts while leaving rules, sync, and goal scoring to the arena.
export function createArenaBehavior({random = Math.random, memory, care} = {}) {
  const careStore = care ?? (memory && Number.isFinite(memory.hunger) ? memory : null);
  const brain = createBrain(memory ?? careStore);
  const interest = createYarnInterest(random);
  const cue = createYarnCue();
  let cooldownUntil = 0;
  let wasChasing = false;

  function noticeBall(time, speed, striker = null) {
    cue.emit(time, speed, striker);
  }

  function coolDown(until) {
    cooldownUntil = Math.max(cooldownUntil, until);
  }

  function resetRound() {
    cooldownUntil = 0;
    wasChasing = false;
  }

  function feedback(result) {
    brain.feedback(result);
  }

  function inspectSocial(actor, companions, {scale, curiosity, preferCat, slot, active}) {
    if (!companions?.length) return null;
    const distance = peer => Math.hypot(peer.x - actor.x, peer.y - actor.y);
    const invited = companions.some(peer => peer.greeting_to === slot &&
      distance(peer) <= petClearance(scale, peer) + 70 * scale);
    const preferred = other => preferCat && other.is_duck === false;
    const candidate = companions.find(other => (other.moving || preferred(other)) && other.available && !other.airborne &&
      distance(other) <= (250 + 270 * curiosity + (preferred(other) ? 135 : 0)) * scale &&
      distance(other) > petClearance(scale, other) * (preferred(other) ? 0.72 : 1));
    return {
      active: Boolean(active),
      invited,
      candidate: Boolean(candidate),
      preferred: Boolean(candidate && preferred(candidate))
    };
  }

  function advance(dt, {
    time, actor, toy, scale, bounds, traits = {}, species = '猫', ballSpec,
    mouseControl = false, held = false, dragBall = false, napping = false,
    celebrating = false, facility = null, play = null, encounter = null,
    companions = [], hasLandmarks = false, slot = 0, care: liveCare = careStore, canAskForFood = true
  }) {
    const sc = Math.max(0.4, scale || 1);
    const cooling = time < cooldownUntil;
    const baseDrive = traits.ballDrive ?? 0.6;
    const drive = clamp(baseDrive * (ballSpec?.interestMul ?? 1), 0.05, 1);
    const nearby = Math.hypot(actor.x - toy.x, actor.y - toy.y) <= yarnNoticeRadius(drive) * sc * 1.35;
    const rolling = Math.hypot(toy.vx, toy.vy) / sc;
    const rawCue = cue.read(time);
    const signal = rawCue && rawCue.striker !== slot ? rawCue : null;

    const restingAtFacility = Boolean(facility &&
      (facility.action === 'sleep' || facility.action === 'sun' || facility.action === 'hide'));
    const freeForBall = !mouseControl && !held && !dragBall && !napping && !celebrating &&
      !play && !cooling && actor.mode !== 'tennis';
    const externallySeeded = Boolean(freeForBall && actor.autoPlay &&
      (actor.ballInterest ?? 0) >= 0.5 && interest.value < 0.5);

    const status = interest.advance(dt, nearby && !dragBall ? rolling : 0, traits.ballThreshold ?? 0.25, drive, {
      cue: freeForBall && nearby ? signal : null,
      decay: traits.ballDecay,
      playful: traits.playful,
      canRecover: freeForBall && nearby && !facility && !encounter?.active,
      approaching: Boolean(actor.autoPlay),
      playing: Boolean(actor.autoPlay && rolling > 18),
      seed: externallySeeded
    });
    if (!mouseControl) actor.ballInterest = interest.value;

    const restFacts = {
      active: napping || restingAtFacility,
      enter: false,
      wake: false,
      canRest: !mouseControl && !held && !dragBall && !celebrating && !play && !facility &&
        ['idle', 'sit', 'walk', 'jog', 'run'].includes(actor.clip)
    };
    const curiosity = traits.curiosity ?? clamp((traits.playful ?? 0.55) * 0.7 + (1 - (traits.lazy ?? 0.5)) * 0.3);
    const socialPeek = inspectSocial(actor, companions, {
      scale: sc, curiosity, preferCat: species === '鸭', slot, active: encounter?.active
    });
    const socialFacts = socialPeek ? {
      available: !mouseControl && !held && !dragBall && !celebrating && !play && !facility && !napping,
      ...socialPeek
    } : null;
    const exploreFacts = hasLandmarks && !mouseControl && !held && !dragBall && !celebrating &&
      !play && !facility && !napping ? {
        available: true, active: false, ready: true, interest: 0.65
      } : null;

    const careFacts = liveCare ? {
      hunger: liveCare.hunger,
      energy: liveCare.energy,
      affinity: liveCare.affinity,
      canBeg: canAskForFood && !mouseControl && !held && !dragBall && !celebrating && !play && !facility && !napping &&
        ['idle', 'sit', 'walk', 'jog', 'run', 'beg'].includes(actor.clip)
    } : null;

    const blocked = mouseControl || held || dragBall || celebrating || Boolean(play) ||
      actor.mode === 'tennis' || (Boolean(facility) && !restingAtFacility);

    const decision = brain.decide({
      time, actor, toy, scale: sc, bounds, traits,
      nearby: freeForBall && nearby,
      engaged: freeForBall && status.engaged,
      cue: freeForBall ? signal?.id : null,
      blocked,
      committed: false,
      rest: restFacts,
      social: socialFacts,
      explore: exploreFacts,
      care: careFacts
    });

    const chasing = !cooling && (decision.intent === 'chase' || decision.intent === 'intercept');
    const reacting = !cooling && (decision.intent === 'watch' || decision.intent === 'evade');
    const evadeTarget = decision.intent === 'evade' ? decision.target : null;
    const faceBall = decision.intent === 'watch';
    const begging = decision.intent === 'beg';
    const shouldRest = decision.intent === 'rest' && !napping && !facility &&
      (Boolean(actor.runTired) || (wasChasing && !chasing));
    const allowExplore = !mouseControl && !facility && !celebrating && decision.intent === 'explore';
    const allowSocial = !mouseControl && !facility && !celebrating && decision.intent === 'social';
    const pursuit = decision.intent === 'evade' ? 1 : chasing ? pursuitSpeed(interest.value) : undefined;
    const chasePhase = decision.intent === 'evade' ? 'evading'
      : decision.intent === 'watch' ? 'watching'
      : chasing ? (interest.value < 0.4 ? 'stalking' : 'chasing')
      : 'none';

    wasChasing = chasing;
    return {
      decision,
      intent: decision.intent,
      interest: interest.value,
      chasing,
      reacting,
      evadeTarget,
      faceBall,
      begging,
      shouldRest,
      allowExplore,
      allowSocial,
      pursuit,
      chasePhase
    };
  }

  return {
    advance, noticeBall, coolDown, resetRound, feedback,
    get decision() { return brain.state; },
    get ballInterest() { return interest.value; }
  };
}

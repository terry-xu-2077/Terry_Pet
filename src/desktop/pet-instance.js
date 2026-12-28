import {createBrain} from '../behavior/brain.js';
import {clinginess} from '../engine/clingy.js';
import {animals} from '../animals/catalog.js';
import {aimTongue} from '../animals/frog/tongue.js';
import {readOutfit} from '../accessories/catalog.js';
import {createDecoration} from '../accessories/render.js';
import {clamp, follow, mix, smoothstep, TAU, wrapAngle} from '../engine/math.js';
import {createBall, dragBall, throwBall, updateBall} from '../toys/ball.js';
import {drawYarnBall} from '../lan/balls.js';
import {inPetGrabArea, petGrabArea, userFacingYaw} from '../playground/pet-grab.js';
import {createDesktopActions} from './actions.js';
import {createDuckPetting} from '../playground/duck-petting.js';
import {chooseInterestPoint, desktopInterestPoints} from '../playground/curiosity.js';
import {drawDesktopMusicNotes, swayToDesktopMusic} from './music.js';
import {createPetNap, yarnTouchesPet} from '../playground/nap.js';
import {createDesktopIdleFacing, createDesktopObservation, isDesktopIdle} from './observation.js';
import {createDesktopRoutine} from './routine.js';
import {defaultDesktopAnimal, profileKey, readDesktopProfile, readRoster, rosterKey} from './profile.js';
import {createPetSocial, petSpacing, socialCuriosity} from '../playground/social.js';
import {createDesktopYarnPlay, desktopYarnBounds, desktopYarnPose, desktopYarnPursuit, moveDesktopYarnAerial} from './yarn-play.js';
import {createYarnCue, createYarnInterest, visibleYarnCue} from './yarn-interest.js';
import {carriedBallScale, yarnNoticeRadius, yarnCarryWeight, yarnChaseGuide, yarnInMouth, yarnPlayGuide, yarnPlayPose} from '../toys/yarn-play.js';
import {desktopTypingPose, drawDesktopKeyboard, typingTailSide, wagDesktopTail, withinDesktopTypingRange} from './typing.js';
import {createScreenToy} from './screen-toy.js';
import {companionTarget, coversInput, crossesInput, desktopInputZone, routeAroundInput} from './input-avoidance.js';
import {sfx} from '../lan/sfx.js';

// Both desktop hosts run the same simulation. Slot zero coordinates the shared ball.
export function createPet(host, slot) {
  let brain = createBrain();
  let pauseUntil = 0, lastInput;
  const primary = slot === 0;
  const screenToy = createScreenToy((command, args) => command === 'paint_screen_prop' ?
    host.paintCircle(slot, args.visual) : host.scanCircle(args.request), text => host.status(text, slot));
  let active = false;
  let roster = readRoster();
  let drawScale = 1.18;
  const gpuSamples = 3;
  const toy = createBall();
  const world = {
    scale: drawScale, simTime: 0, speedFactor: 0.56, pointer: null, dragId: null,
    toy, allowIdleBallPlay: false, allowCursorPounce: false, managedBallInterest: true, requirePounceRunUp: true,
    rawCursor: {x: 0, y: 0, speed: 0},
    bounds(x, y) {
      const screen = nearestDisplay(x, y);
      return {x: clamp(x, screen.left, screen.right - 1), y: clamp(y, screen.top, screen.bottom - 1)};
    }
  };
  let animal = animals.find(entry => entry.id === defaultDesktopAnimal);
  let behavior = animal.createBehavior(animal, world);
  let {actor} = behavior;
  let decoration = null;
  const routine = createDesktopRoutine();
  const actions = createDesktopActions();
  const duckPetting = createDuckPetting();
  let yarnInterest = createYarnInterest();
  const observation = createDesktopObservation();
  const idleFacing = createDesktopIdleFacing();
  const yarnCue = createYarnCue();
  const nap = createPetNap();
  const yarnPlay = createDesktopYarnPlay();
  let frame;
  let pose;
  let grabId = null;
  let activity = 'rest';
  let wanderTarget = null;
  let lastInterestPoint;
  let inspection;
  let yarnOffset = null;
  let yarnThrown = false;
  let previousYarn, lastContact;
  let playJob;
  let playAvailable = false;
  let wantsYarn = false;
  let keepsYarn = false;
  let screenToyBusy = false;
  let napping = false;
  let wakeRecoveryPending = false;
  let grabSpin = 0;
  let pendingDizzy = false;
  let typing = false;
  let typingBeat = 0;
  let typingBlend = 0;
  let typingPrep = 0;
  let typingDuration = 0;
  let typingSide;
  let inputZone;
  let quickWagAt = -10;
  let mouseTapUntil = 0;
  let lastClickSerial;
  let foregroundBounds;
  let duckWasEnjoying = false;
  let nextForegroundSample = 0;
  let musicBlend = 0;
  let social = createPetSocial(slot);
  let encounter = {};
  let socialAvailable = false;
  let curiosity = 0;
  let profileId;
  let nextFlight = 9 + slot * 2;
  let nextPurr = 0;
  let wasVocal = false;
  let wasPurring = false;

  function playVoice() {
    sfx.playCall(animal.call, 0.63);
  }

  function loadSlot() {
    roster = readRoster();
    const id = roster.enabled[slot];
    if (!id) return;
    if (profileId !== id) {
      brain = createBrain(host.memoryFor?.(id));
      typing = false;
      typingBlend = typingPrep = pauseUntil = 0;
      lastInput = undefined;
      yarnInterest = createYarnInterest();
      wakeRecoveryPending = false;
      wasVocal = false;
      wasPurring = false;
      social = createPetSocial(slot);
      encounter = {};
      profileId = id;
    }
    drawScale = 1.18 * roster.size / 100;
    applyProfile(readDesktopProfile(id));
    if (primary) host.syncCount?.(roster.enabled.length);
  }

  function applyProfile(profile) {
    const next = animals.find(entry => entry.id === profile.animalId) ?? animal;
    if (next.createBehavior !== animal.createBehavior) {
      releaseGrab();
      const {x, y, yaw} = actor;
      behavior = next.createBehavior(next, world);
      actor = Object.assign(behavior.actor, {x, y, yaw});
      routine.setDown();
      activity = 'rest';
      wanderTarget = null;
      typing = false;
      typingBlend = 0;
      typingPrep = 0;
      quickWagAt = -10;
      mouseTapUntil = 0;
      napping = false;
      nap.reset();
      actions.reset();
      world.pointer = null;
    }
    animal = next;
    world.petPersonality = profile.personality;
    curiosity = socialCuriosity(profile.personality, profileId, next.id);
    behavior.setPersonality?.(profile.personality);
    actor.ballInterest = yarnInterest.value;
    routine.setPersonality(profile.personality);
    decoration = createDecoration(animal, readOutfit(animal, profile.outfit));
    pose = behavior.evaluate(0);
  }

  function nearestDisplay(x, y) {
    let nearest, best = Infinity;
    for (const display of frame.displays) {
      const dx = x - clamp(x, display.left, display.right - 1);
      const dy = y - clamp(y, display.top, display.bottom - 1);
      const distance = dx * dx + dy * dy;
      if (distance < best) {
        nearest = display;
        best = distance;
      }
    }
    return nearest;
  }

  function workPoint(display, x, y) {
    const horizontal = Math.min(82 * display.scale, (display.workRight - display.workLeft) * 0.45);
    const height = display.workBottom - display.workTop;
    return {
      x: clamp(x, display.workLeft + horizontal, display.workRight - horizontal),
      y: clamp(y, display.workTop + Math.min(104 * display.scale, height * 0.65),
        display.workBottom - Math.min(28 * display.scale, height * 0.25))
    };
  }

  function crossing(from, to, target) {
    const lowY = Math.max(from.top, to.top);
    const highY = Math.min(from.bottom, to.bottom) - 1;
    if (lowY <= highY && (from.right === to.left || from.left === to.right)) {
      const x = from.right === to.left ? to.left + 95 * to.scale : to.right - 95 * to.scale;
      return {x: clamp(x, to.left, to.right - 1), y: clamp(target.y, lowY, highY)};
    }
    const lowX = Math.max(from.left, to.left);
    const highX = Math.min(from.right, to.right) - 1;
    if (lowX <= highX && (from.bottom === to.top || from.top === to.bottom)) {
      const y = from.bottom === to.top ? to.top + 95 * to.scale : to.bottom - 95 * to.scale;
      return {x: clamp(target.x, lowX, highX), y: clamp(y, to.top, to.bottom - 1)};
    }
    return null;
  }

  function followTarget(display, cursorDisplay, target) {
    if (display === cursorDisplay) return target;
    const seen = new Set([display]);
    const pending = [{display, first: null}];
    for (const current of pending) {
      for (const next of frame.displays) {
        if (seen.has(next)) continue;
        const portal = crossing(current.display, next, target);
        if (!portal) continue;
        const first = current.first ?? portal;
        if (next === cursorDisplay) return first;
        seen.add(next);
        pending.push({display: next, first});
      }
    }
    return workPoint(display, target.x, target.y);
  }

  function pickWanderTarget(display) {
    const yarn = primary && !playJob && world.dragId === null && Math.hypot(toy.vx, toy.vy) < 30 * world.scale ?
      {x: toy.x, y: toy.y} : null;
    return chooseInterestPoint(actor, {
      points: desktopInterestPoints(actor, display, foregroundBounds, yarn, world.scale),
      bounds: (x, y) => workPoint(display, x, y), scale: world.scale, curiosity, previous: lastInterestPoint
    });
  }

  function rollYarn(display, dt) {
    const {scale} = display;
    Object.assign(world, desktopYarnBounds(display));
    const speed = Math.hypot(toy.vx, toy.vy);
    if (speed === 0) yarnThrown = false;
    if (world.dragId !== null || speed === 0) return;
    if (!yarnThrown) {
      const roll = Math.min(1, 230 * scale / speed) * Math.exp(-0.55 * dt);
      toy.vx *= roll;
      toy.vy *= roll;
    }
    updateBall(toy, {...world, scale}, dt);
  }

  function facePoint(target, dt, rate = 4.2) {
    if (Math.hypot(target.x - actor.x, target.y - actor.y) < 3 * world.scale) return;
    const bearing = Math.atan2(target.x - actor.x, target.y - actor.y);
    const delta = wrapAngle(bearing - actor.yaw);
    actor.yaw = wrapAngle(actor.yaw + clamp(delta, -rate * dt, rate * dt));
  }

  function faceUser(cursor, dt, rate = 3.1) {
    const delta = wrapAngle(userFacingYaw(actor, cursor, world.scale) - actor.yaw);
    actor.yaw = wrapAngle(actor.yaw + clamp(delta, -rate * dt, rate * dt));
  }

  function moveHeldYarn(x, y, now) {
    const display = nearestDisplay(x, y);
    const bounds = desktopYarnBounds(display);
    Object.assign(world, bounds);
    dragBall(toy, {...bounds, scale: display.scale}, x + yarnOffset.x, y + yarnOffset.y, now);
  }

  function handleYarnEvent({phase, x, y}) {
    const now = performance.now();
    if (phase === 'start' && world.dragId === null) {
      yarnOffset = {x: toy.x - x, y: toy.y - y};
      world.dragId = 'yarn';
      toy.dragTrail = [{x: toy.x, y: toy.y, t: now}];
      toy.vx = toy.vy = 0;
    } else if (world.dragId === 'yarn') {
      if (phase === 'release') moveHeldYarn(x, y, now);
      else toy.dragTrail = [];
      throwBall(toy, now);
      world.dragId = null;
      yarnOffset = null;
      yarnThrown = toy.vx !== 0 || toy.vy !== 0;
      if (phase === 'release') {
        const scale = nearestDisplay(toy.x, toy.y).scale;
        yarnCue.emit(world.simTime, Math.hypot(toy.vx, toy.vy) / scale);
      }
    }
  }

  function chooseActivity(dt, display, cursorDisplay) {
    const raw = world.rawCursor;
    if (actor.mode === 'fly' || actor.clip === 'fly') return;
    const arrived = wanderTarget && Math.hypot(wanderTarget.x - actor.x, wanderTarget.y - actor.y) <= 28 * world.scale;
    const next = routine.advance(dt, {
      arrived,
      performing: actions.playing || Boolean(inspection)
    });
    if (next !== activity) {
      if (actions.playing) {
        actions.reset();
        behavior.selectMode('follow');
      }
      inspection = activity === 'wander' && next === 'rest' && arrived && wanderTarget.feature ?
        {feature:wanderTarget.feature, since:world.simTime, acted:false} : null;
      if (inspection) lastInterestPoint = wanderTarget;
      activity = next;
      actor.autoPlay = false;
      actor.returning = false;
      wanderTarget = activity === 'wander' ? pickWanderTarget(display) : null;
    }
    if (activity === 'rest') {
      if (inspection) {
        const elapsed = world.simTime - inspection.since;
        const {feature} = inspection;
        const target = feature.focus ?? feature;
        world.pointer = null;
        if (actor.speed < 10 * world.scale) facePoint(target, dt, 2.7);
        if (!inspection.acted && elapsed > 0.65 && actor.speed < 6 * world.scale) {
          inspection.acted = true;
          behavior.selectMode('sit');
        }
        if (elapsed < 2.8) return;
        inspection = null;
        behavior.selectMode('follow');
      }
      if (pendingDizzy && animal.species === '猫') {
        pendingDizzy = false;
        behavior.playAction(actions.react(animal, 'spinFall'));
        return;
      }
      const resting = actor.clip === 'sleep' || actor.clip === 'lieDown' || actor.clip === 'wake';
      const cue = actions.advance(dt, animal, actor.speed < 12 * world.scale && !resting);
      if (cue === 'follow') behavior.selectMode('follow');
      else if (cue) {
        world.pointer = null;
        if (behavior.playAction) behavior.playAction(cue);
        else behavior.selectMode(cue);
      }
      if (actions.playing) return;
    }
    world.pointer = null;
    if (activity === 'mouse') {
      const target = clinginess(world.petPersonality) >= 0.7 ?
        companionTarget(actor, raw, null, cursorDisplay.scale, (x,y) => workPoint(cursorDisplay, x, y)) :
        workPoint(cursorDisplay, raw.x, raw.y);
      world.pointer = target && followTarget(display, cursorDisplay, target);
    } else if (activity === 'wander') {
      world.pointer = wanderTarget;
      world.directMove = true;
      if (animal.species === '鸭' && actor.clip === 'run' && wanderTarget?.feature?.kind === 'edge' &&
          Math.hypot(wanderTarget.x - actor.x, wanderTarget.y - actor.y) > 205 * world.scale &&
          world.simTime >= nextFlight && curiosity > 0.47) {
        nextFlight = world.simTime + 18;
        behavior.selectMode('fly', wanderTarget);
      }
    }
  }

  function advance(dt) {
    const display = nearestDisplay(actor.x, actor.y);
    const {cursor_x: x, cursor_y: y} = frame;
    const cursorDisplay = nearestDisplay(x, y);
    const raw = world.rawCursor;
    if (x !== raw.x || y !== raw.y) {
      raw.speed = Math.hypot(x - raw.x, y - raw.y) / Math.max(dt, 0.016) / display.scale;
      raw.x = x;
      raw.y = y;
    } else {
      raw.speed *= Math.exp(-9 * dt);
    }
    const scale = drawScale * display.scale;
    // Native cadence reports a live rate for 950 ms after a key. Keep the seat for 4 s total.
    if (frame.typing_rate > 0) pauseUntil = world.simTime + 3.05;
    const resuming = world.simTime < pauseUntil;
    const input = frame.typing_active || resuming ? lastInput : null;
    const caret = input?.caret;
    inputZone = desktopInputZone(input, scale);
    const inputCovered = coversInput(actor, inputZone);
    const typingTarget = caret ?? raw;
    const typingDisplay = nearestDisplay(typingTarget.x, typingTarget.y);
    const inRange = withinDesktopTypingRange(actor, typingTarget, typingDisplay.scale);
    const previousClip = actor.clip;
    const click = frame.mouse_click?.serial !== lastClickSerial ? frame.mouse_click : null;
    lastClickSerial = frame.mouse_click?.serial;
    if (scale !== world.scale) {
      world.scale = scale;
      behavior.resetFeet();
    }
    const sharedYarn = primary ? null : frame.yarn_motion;
    if (sharedYarn) Object.assign(toy, {x: sharedYarn.x, y: sharedYarn.y, vx: sharedYarn.vx, vy: sharedYarn.vy, spin: sharedYarn.spin ?? toy.spin});
    const yarnDisplay = nearestDisplay(toy.x, toy.y);
    world.simTime += dt;
    if (!primary) playJob = sharedYarn?.play ?? null;
    const carrying = playJob?.phase === 'lift' || playJob?.phase === 'carry' || playJob?.phase === 'drop';
    if (!primary) Object.assign(world, desktopYarnBounds(display));
    else if (world.dragId === 'yarn') moveHeldYarn(x, y, performance.now());
    else if (!carrying) rollYarn(yarnDisplay, dt);
    const lastYarn = previousYarn ?? toy;
    const bumped = !carrying && Math.hypot(lastYarn.x - toy.x, lastYarn.y - toy.y) > 0.4 * world.scale &&
      yarnTouchesPet(lastYarn, toy, actor, world.scale);
    previousYarn = {x: toy.x, y: toy.y};
    const speed = Math.hypot(toy.vx, toy.vy) / yarnDisplay.scale;
    const yarnHeld = world.dragId !== null || sharedYarn?.held === true;
    const yawBefore = actor.yaw;
    const keyboardRate = frame.typing_rate;
    const napUpdate = nap.advance(dt, actor, {cursor: raw, scale: world.scale, species: animal.species,
      canDoze: !typing && !playJob && !encounter.active && !actions.playing && !yarnHeld &&
        grabId === null && actor.lift <= 0 && !actor.autoPlay && ['idle','sit','pet','walk'].includes(actor.clip),
      bumped, held: grabId !== null || actor.lift > 0});
    napping = Boolean(napUpdate.active);
    if (napUpdate.enter || napUpdate.wake) {
      actions.reset();
      if (grabId === null) behavior.selectMode(napUpdate.enter ? 'sleep' : 'follow');
      if (napUpdate.wake) {
        wakeRecoveryPending = true;
        routine.setDown();
        activity = 'rest';
      }
    }
    const onFeet = ['idle','sit','walk','jog','run'].includes(actor.clip);
    if (wakeRecoveryPending && !napping && onFeet && grabId === null && actor.lift <= 0) {
      yarnInterest.recoverAfterSleep(world.petPersonality.ballDrive);
      wakeRecoveryPending = false;
    }
    const drive = world.petPersonality.ballDrive;
    const threshold = world.petPersonality.ballThreshold;
    const keenness = yarnInterest.value >= 0.5 ? 2 + clinginess(world.petPersonality) : 1;
    const yarnNearby = Math.hypot(toy.x - actor.x, toy.y - actor.y) <= yarnNoticeRadius(drive) * keenness * world.scale;
    const cue = primary ? yarnCue.read(world.simTime) : sharedYarn?.cue;
    const playingYarn = playJob?.free_play && playJob.slot === slot;
    const visibleCue = !yarnHeld && !napping && !inputCovered && grabId === null && actor.lift <= 0 ?
      visibleYarnCue(cue, actor, toy, world.scale, yarnNearby, slot) : null;
    const interest = yarnInterest.advance(dt, yarnNearby && !yarnHeld ? speed : 0, threshold, drive, {
      decay: world.petPersonality.ballDecay,
      playful: world.petPersonality.playful,
      cue: visibleCue,
      playing: Boolean(playJob?.free_play && playJob.has_struck && (playingYarn || keepsYarn)),
      seed: playingYarn && playJob.seed_interest === slot,
      approaching: playingYarn && playJob.phase === 'seek',
      canRecover: yarnNearby && !playJob && !yarnHeld && !napping && !typing &&
        grabId === null && actor.lift <= 0 && activity !== 'mouse'
    });
    actor.ballInterest = yarnInterest.value;
    const ownJob = playJob?.slot === slot ? playJob : null;
    const locked = ownJob && (ownJob.phase !== 'seek' || !ownJob.free_play);
    if (!primary && cue?.striker === slot && cue.id !== lastContact) {
      lastContact = cue.id;
      brain.feedback('contact');
    }
    const choice = brain.decide({
      time:world.simTime, actor, toy, scale, traits:world.petPersonality, bounds:world.bounds,
      nearby:yarnNearby && !yarnHeld && !carrying, engaged:interest.engaged, cue:visibleCue?.id,
      blocked:napping || grabId !== null || actor.lift > 0 || pendingDizzy || actor.mode === 'fly' ||
        actions.playing || screenToyBusy || encounter.active,
      committed:locked, working:frame.typing_active || resuming, nearOwner:inRange,
      cling:clinginess(world.petPersonality)
    });
    const accompany = choice.intent === 'accompany' && !locked;
    const reacting = !locked && (choice.intent === 'watch' || choice.intent === 'evade');
    const chase = choice.intent === 'chase' || choice.intent === 'intercept';
    keepsYarn = interest.engaged && !yarnHeld && (chase || Boolean(locked));
    wantsYarn = keepsYarn && yarnNearby;
    playAvailable = !inputCovered && !napping && !yarnHeld && !typing && grabId === null && actor.lift <= 0 &&
      actor.mode !== 'fly' && !actions.playing && !encounter.active && !pendingDizzy && !screenToyBusy &&
      (playJob?.slot === slot || onFeet);
    if (primary) {
      const self = {slot, x:actor.x, y:actor.y, yaw:actor.yaw, scale:world.scale, moving:actor.speed > 10 * world.scale,
        airborne:actor.lift > 0 || grabId !== null, play_available:playAvailable,
        ball_reach:animal.ballReach, is_duck:animal.species === '鸭', running:actor.clip === 'run' && actor.speed > 95 * world.scale,
        aerial_clear: !crossesInput(actor, toy, inputZone), intercept: brain.state.intent === 'intercept',
        ball_drive:drive, agility:world.petPersonality.agility, ball_interest:yarnInterest.value, want_yarn:wantsYarn, keeps_yarn:keepsYarn};
      const pets = [self, ...frame.peers];
      const invited = !playJob && !yarnHeld &&
        pets.some(pet => pet.want_yarn && pet.play_available && !pet.airborne) ? 'interested' : null;
      const result = yarnPlay.advance(dt, {
        toy, pets, cursor:workPoint(cursorDisplay, x, y), held:yarnHeld, invited,
        released: cue?.striker === null ? cue.id : null,
        land(x, y) {
          const area = nearestDisplay(x, y);
          const bounds = desktopYarnBounds(area);
          return {x:clamp(x, bounds.leftX + bounds.ballMargin, bounds.leftX + bounds.width - bounds.ballMargin),
            y:clamp(y, bounds.topY, bounds.bottomY)};
        }
      });
      playJob = result.job ?? null;
      if (result.launched) {
        yarnThrown = true;
        const striker = result.job.struck ?? result.job.slot;
        if (striker === slot) brain.feedback('contact');
        yarnCue.emit(world.simTime, Math.hypot(toy.vx, toy.vy) / yarnDisplay.scale, striker);
      }
    }
    const ownPlay = playJob?.slot === slot ? playJob : null;
    const strike = playJob?.struck === slot ? playJob.strike_elapsed : null;
    const activePlay = Boolean(ownPlay || strike !== null);
    const joiningYarn = !activePlay && playAvailable && wantsYarn &&
      ((!playJob && speed > 14) || playJob?.free_play);
    const pouncing = ownPlay?.phase === 'pounce' && !crossesInput(actor, toy, inputZone);
    world.pursuit = (ownPlay?.phase === 'seek' || joiningYarn) ? desktopYarnPursuit(yarnInterest.value) :
      choice.intent === 'evade' ? 1 : undefined;
    const screenPlay = screenToy.advance(dt, actor, {
      allow: !accompany && !reacting && !inputCovered && !activePlay && !joiningYarn && !yarnHeld && !actor.autoPlay && !napping && !typing && !typingPrep &&
        !encounter.active && grabId === null && actor.lift <= 0 && !actions.playing && actor.mode !== 'fly',
      automatic: activity === 'rest' && isDesktopIdle(actor) && raw.speed < 32,
      active: frame.visible && !frame.paused, time: world.simTime, scale: world.scale,
      duck: animal.species === '鸭', reach:animal.ballReach, screen: display
    });
    screenToyBusy = Boolean(screenPlay.active);
    const ballBusy = activePlay || joiningYarn || screenToyBusy || reacting;
    const duckEnjoying = duckPetting.advance(dt, actor, raw, world.scale, animal.species === '鸭' &&
      !inputCovered && !napping && !typing && !ballBusy && grabId === null && actor.lift <= 0 && !encounter.active &&
      !actor.autoPlay && ['idle','sit','walk','wag','flap','dance','march','spin','quack'].includes(actor.clip));
    if (duckEnjoying && !duckWasEnjoying) {
      actions.reset();
      behavior.selectMode('sit');
      inspection = null;
    } else if (duckWasEnjoying && !duckEnjoying && !napping && grabId === null && !activePlay && !screenToyBusy) {
      routine.setDown();
      activity = 'rest';
      wanderTarget = null;
    }
    duckWasEnjoying = duckEnjoying;
    const canType = () => (keyboardRate > 0 || (typing && resuming)) && inRange &&
      grabId === null && actor.lift <= 0 && !inputCovered && !napping && !ballBusy &&
      (accompany || activity === 'rest') && !actions.playing && !pendingDizzy && !encounter.active && !duckEnjoying;
    if (!canType()) typingPrep = 0;
    if (typing && !canType()) {
      typing = false;
      if (grabId === null) behavior.selectMode('follow');
    }
    const socialInterrupted = grabId !== null || actor.lift > 0 || yarnHeld || Boolean(playJob) || joiningYarn || screenToyBusy ||
      inputCovered || accompany || reacting || actor.autoPlay || pendingDizzy || duckEnjoying || napping || typingPrep > 0;
    socialAvailable = !socialInterrupted && !typing && !actions.playing &&
      (activity === 'rest' || activity === 'wander') && (actor.mode === 'follow' || actor.mode === 'sit') &&
      ['idle','sit','walk','jog','run'].includes(actor.clip);
    encounter = social.advance(dt, actor, frame.peers, {
      available: socialAvailable, interrupt: socialInterrupted, ready: isDesktopIdle(actor),
      scale: world.scale, curiosity, preferCat: animal.species === '鸭'
    });
    const canTap = !accompany && !reacting && activity === 'mouse' && !inputCovered && !napping && !typing && !activePlay &&
      !joiningYarn && !screenToyBusy && !yarnHeld && !encounter.active && grabId === null &&
      actor.lift <= 0 && actor.mode !== 'fly' && !pendingDizzy;
    if (mouseTapUntil && (!canTap || world.simTime >= mouseTapUntil)) {
      mouseTapUntil = 0;
      if (!napping && grabId === null && actor.lift <= 0) behavior.selectMode('follow');
    }
    if (canTap && click && !mouseTapUntil && !inPetGrabArea(click.x, click.y, grabArea())) {
      const turn = wrapAngle(Math.atan2(click.x - actor.x, click.y - actor.y) - actor.yaw);
      facePoint(click, 0.12, 8);
      const clip = animal.species === '猫' ? (turn < 0 ? 'pawRight' : 'pawLeft') : animal.tap;
      if (behavior.playAction) behavior.playAction(clip);
      else behavior.selectMode(clip);
      mouseTapUntil = world.simTime + animal.clips[clip].duration;
    }
    world.directMove = Boolean(encounter.target);
    if (encounter.finished && !napping && grabId === null && actor.lift <= 0) behavior.selectMode('follow');
    if (grabId !== null) behavior.drag(x, y);
    else if (napping) {
      world.pointer = null;
      world.directMove = false;
      actor.turnRate = 0;
    } else if (inputCovered) {
      world.pointer = null;
    } else if ((accompany || reacting) && !activePlay && !duckEnjoying) {
      if (!typing && (actor.mode !== 'follow' || actor.autoPlay || actor.returning)) behavior.selectMode('follow');
      inspection = null;
      const target = accompany ? companionTarget(actor, typingTarget, inputZone, typingDisplay.scale,
        (x, y) => workPoint(typingDisplay, x, y)) : choice.target;
      world.pointer = typing ? null : target && (accompany ? followTarget(display, typingDisplay, target) : target);
      world.directMove = Boolean(world.pointer);
      if (!world.pointer && !typing) facePoint(accompany ? typingTarget : toy, dt, 5.2);
    } else if (activePlay) {
      if (actor.mode !== 'follow' || actor.autoPlay || actor.returning) behavior.selectMode('follow');
      const cursor = workPoint(cursorDisplay, x, y);
      const guide = yarnPlayGuide(ownPlay, slot, actor, toy, cursor, world.scale, animal.ballReach);
      const goal = ownPlay?.phase === 'carry' ? cursorDisplay : yarnDisplay;
      world.pointer = guide.target && (display === goal ? workPoint(display, guide.target.x, guide.target.y) : followTarget(display, goal, guide.target));
      world.directMove = Boolean(world.pointer);
      if (!world.pointer && guide.face && actor.speed < 10 * world.scale) facePoint(guide.face, dt, 5.2);
      if (ownPlay?.phase === 'drop') facePoint(raw, dt, 2.3);
    } else if (joiningYarn) {
      if (actor.mode !== 'follow' || actor.autoPlay || actor.returning) behavior.selectMode('follow');
      const guide = yarnChaseGuide(actor, toy, slot, world.scale);
      world.pointer = guide.target && (display === yarnDisplay ? workPoint(display, guide.target.x, guide.target.y) :
        followTarget(display, yarnDisplay, guide.target));
      world.directMove = Boolean(world.pointer);
      if (!world.pointer && actor.speed < 10 * world.scale) facePoint(toy, dt, 4.0);
    } else if (screenToyBusy) {
      if (actor.mode !== 'follow') behavior.selectMode('follow');
      world.pointer = screenPlay.target ? world.bounds(screenPlay.target.x, screenPlay.target.y) : null;
      world.directMove = Boolean(world.pointer);
      if (screenPlay.face && !world.pointer && actor.speed < 11 * world.scale) facePoint(screenPlay.face, dt, 4.8);
    } else if (encounter.active) {
      if (encounter.target && actor.mode !== 'follow') behavior.selectMode('follow');
      world.pointer = encounter.target ? workPoint(display, encounter.target.x, encounter.target.y) : null;
      if (encounter.face && actor.speed < 4 * world.scale) {
        const bearing = Math.atan2(encounter.face.x - actor.x, encounter.face.y - actor.y);
        actor.yaw = wrapAngle(actor.yaw + clamp(wrapAngle(bearing - actor.yaw), -dt * 4.5, dt * 4.5));
      }
      if (encounter.greet) {
        const greeting = animal.call;
        if (behavior.playAction) behavior.playAction(greeting);
        else behavior.selectMode(greeting);
      }
    } else if (duckEnjoying) {
      world.pointer = null;
      faceUser(raw, dt, 3.5);
    } else if (mouseTapUntil) {
      world.pointer = null;
    } else if (!typing && typingPrep === 0 && actor.lift <= 0) {
      chooseActivity(dt, display, cursorDisplay);
    }
    if (playJob && !activePlay && actor.autoPlay) {
      actor.autoPlay = false;
      actor.returning = false;
      world.pointer = null;
    }
    if (inputZone && !napping && grabId === null && actor.lift <= 0 && actor.mode !== 'fly') {
      const target = routeAroundInput(actor, world.pointer, inputZone, (x, y) => workPoint(display, x, y), 18 * scale);
      if (target !== world.pointer) {
        world.pointer = target;
        world.directMove = Boolean(target);
        if (target && actor.mode !== 'follow') behavior.selectMode('follow');
      }
    }
    if (typing || typingPrep > 0) facePoint(typingTarget, dt, typing ? 1.65 : 3.8);
    const mouseSpeed = raw.speed;
    world.suppressBallDodge = true;
    if (napping || activePlay || screenToyBusy || typing || typingPrep > 0) raw.speed = 0;
    behavior.update(dt);
    if (pouncing) moveDesktopYarnAerial(animal, ownPlay, actor, toy, scale, dt, world.bounds);
    if (napping || actor.clip === 'sleep') {
      actor.yaw = yawBefore;
      actor.turnRate = 0;
    }
    if (napping || activePlay || screenToyBusy || typing || typingPrep > 0) raw.speed = mouseSpeed;
    if (!inputCovered && (actor.clip === 'pet' || napUpdate.wake)) faceUser(raw, dt, 2.4);
    if (previousClip !== 'wake' && actor.clip === 'wake') wakeRecoveryPending = true;
    const stoodUp = previousClip === 'sit' && ['idle','walk','jog','run'].includes(actor.clip);
    const wokeUp = napUpdate.wake || (previousClip !== 'wake' && actor.clip === 'wake');
    if ((stoodUp || wokeUp) && grabId === null && Math.random() < 0.50) {
      quickWagAt = world.simTime + (wokeUp && animal.species === '猫' ? 0.76 : 0);
    }
    idleFacing.advance(dt, actor, !inputCovered && !mouseTapUntil && !napping && !typing &&
      typingPrep === 0 && !encounter.active && !inspection && !activePlay && !joiningYarn && !screenToyBusy &&
      !duckEnjoying && activity === 'rest' && !actions.playing && isDesktopIdle(actor));
    if (grabId === null && actor.lift <= 0) {
      const spacing = petSpacing(actor, slot, frame.peers, world.scale, dt);
      if (spacing.x || spacing.y) Object.assign(actor, world.bounds(actor.x + spacing.x, actor.y + spacing.y));
    }
    if (grabId !== null) {
      const turned = wrapAngle(actor.yaw - yawBefore);
      grabSpin = grabSpin * Math.exp(-dt * 0.3) + turned;
    }
    if (actor.clip === 'pet' && raw.speed < 15 && actor.petCharge > 0.9 && world.simTime >= nextPurr && !actions.playing) {
      nextPurr = world.simTime + 20;
      if (activity === 'rest') {
        actions.react(animal, 'purr360');
        behavior.playAction?.('purr360');
      }
    }
    const idle = activity === 'rest' && !actions.playing && isDesktopIdle(actor);
    const ready = idle || (accompany && !world.pointer && isDesktopIdle(actor));
    if (!typing && !ready) typingPrep = 0;
    if (!typing && ready && canType()) typingPrep += dt;
    if (!typing && typingPrep >= 0.48) {
      if (typingBlend === 0) typingBeat = 0;
      behavior.selectMode('sit');
      world.pointer = null;
      typingPrep = 0;
      typingDuration = 0;
      typingSide = typingTailSide(actor.yaw);
      typingBlend = Math.max(typingBlend, 0.38);
      typing = true;
    }
    if (typing) {
      typingDuration += dt;
      if (keyboardRate > 0) typingBeat += dt * keyboardRate * smoothstep(0.04, 0.52, typingDuration);
      else typingBeat = mix(typingBeat, Math.ceil(typingBeat), follow(16, dt));
    }
    typingBlend = napping || grabId !== null || actor.lift > 0 || ballBusy || (!accompany && activity !== 'rest') || encounter.active || duckEnjoying ? 0 :
      clamp(typingBlend + dt * (typing ? 3.6 : -5));
    const canObserve = idle && !accompany && !reacting && !typing && !encounter.active && !screenToyBusy && !duckEnjoying &&
      !activePlay && !joiningYarn;
    const gaze = observation.advance(dt, actor, canObserve ? {
      cursor: raw, peers: frame.peers, yarn: primary || sharedYarn ? {x: toy.x, y: toy.y, speed} : null,
      window: foregroundBounds, display, scale
    } : undefined);
    pose = behavior.evaluate(dt);
    if (canObserve) {
      const headTurn = gaze.yaw * gaze.weight;
      pose.head.yaw += Math.abs(actor.yaw) < 1.31 ? clamp(headTurn, -1.31 - actor.yaw, 1.31 - actor.yaw) :
        -Math.sign(actor.yaw) * 0.42 * gaze.weight;
      pose.head.pitch += gaze.pitch * gaze.weight;
      if (animal.species === '猫') pose.eyes.lookX += gaze.yaw * gaze.weight * 0.4;
    }
    const wagTime = world.simTime - quickWagAt;
    if (!napping && !activePlay && !typing && grabId === null && wagTime >= 0 && wagTime < 0.78) {
      wagDesktopTail(animal, pose, wagTime, smoothstep(0, 0.10, wagTime) *
        (1 - smoothstep(0.53, 0.78, wagTime)), 4.6);
    }
    if (typingBlend > 0 || typingPrep > 0) {
      const amount = Math.max(smoothstep(0, 1, typingBlend), smoothstep(0, 0.48, typingPrep) * 0.35);
      pose = animal.pose.lerp(pose, desktopTypingPose(animal, actor.yaw, typingBeat, world.simTime, typingSide), amount);
    }
    if (activePlay && (ownPlay?.phase !== 'pounce' || pouncing)) {
      pose = desktopYarnPose(animal, pose, ownPlay, strike);
      aimTongue(pose, actor, playJob.contact ?? toy, scale);
    }
    if (screenPlay.job || screenPlay.strike !== undefined && screenPlay.strike !== null) {
      pose = yarnPlayPose(animal, pose, screenPlay.job, screenPlay.strike);
      aimTongue(pose, actor, screenPlay.contact ?? screenPlay.face, scale);
    }
    if (duckEnjoying) duckPetting.apply(pose, world.simTime);
    const cat = animal.species === '猫';
    const vocal = cat ? actor.meowTime >= 0 || actor.clip === 'meow' :
      actor.quackTime >= 0 || actor.clip === animal.call || (pose.fx?.quack ?? 0) > 0.18;
    const purring = cat && (actor.clip === 'pet' || actor.clip === 'purr360');
    if (vocal && !wasVocal) playVoice();
    if (purring && !wasPurring) sfx.playPurr(0.48);
    wasVocal = vocal;
    wasPurring = purring;
    const listening = frame.music_playing && grabId === null && actor.lift <= 0 &&
      !typing && !typingPrep && !napping && !activePlay && !encounter.active && !duckEnjoying && ['idle','sit','walk'].includes(actor.clip);
    musicBlend = mix(musicBlend, listening ? 1 : 0, follow(listening ? 3 : 5, dt));
    if (musicBlend > 0.02 && !typing && !encounter.active && actor.lift <= 0) {
      swayToDesktopMusic(pose, world.simTime + slot * 0.22, musicBlend);
    }
  }

  function yarnMotion() {
    return {
      x: Math.round(toy.x), y: Math.round(toy.y), spin: toy.spin, vx: toy.vx, vy: toy.vy,
      held: world.dragId !== null, hidden: yarnIsCarried(), play: playJob, cue: yarnCue.read(world.simTime)
    };
  }

  function yarnIsCarried() {
    return yarnCarryWeight(playJob) !== null;
  }

  function yarnHitArea() {
    const radius = 18 * nearestDisplay(toy.x, toy.y).scale;
    return {x: toy.x, y: toy.y, rx: radius, ry: radius};
  }

  function grabArea() {
    return petGrabArea(actor, world.scale, animal.species);
  }

  function contextArea() {
    const s = world.scale;
    return {
      x: actor.x,
      y: actor.y - (33 + (actor.lift || 0) * 0.927) * s,
      rx: 48 * s,
      ry: 42 * s
    };
  }

  function releaseGrab() {
    if (grabId === null) return;
    const id = grabId;
    grabId = null;
    pendingDizzy = animal.species === '猫' && Math.abs(grabSpin) >= TAU * 1.25;
    behavior.drop();
    routine.setDown();
    activity = 'rest';
    actions.reset();
    wanderTarget = null;
    world.pointer = null;
    host.releaseCapture(id);
  }

  function pointerDown(x, y, id) {
    if (grabId !== null || !frame?.visible || frame.paused || coversInput(actor, inputZone)) return false;
    if (!inPetGrabArea(x, y, grabArea())) return false;
    grabId = id;
    grabSpin = 0;
    actions.reset();
    napping = false;
    nap.reset();
    world.pointer = null;
    behavior.grab(x, y);
    return true;
  }

  function contextAt(x, y) {
    return grabId === null && Boolean(frame?.visible) && !coversInput(actor, inputZone) &&
      inPetGrabArea(x, y, contextArea());
  }

  function update(next, dt, frozen) {
    frame = next;
    active = frame.visible && !frame.paused;
    if (active && !frozen) advance(dt);
    else {
      lastClickSerial = frame.mouse_click?.serial;
      if (!active) screenToy.clear();
    }
    if (!active) releaseGrab();
  }

  function wantsForeground(now) {
    const sample = active && (frame.typing_active || activity === 'rest') && now >= nextForegroundSample;
    if (sample) nextForegroundSample = now + (frame.typing_active ? 105 : 300);
    return sample;
  }

  function receiveForeground(next) {
    foregroundBounds = next.foreground_bounds;
    if (next.typing_active) lastInput = next.text_input;
    else if (world.simTime >= pauseUntil) lastInput = undefined;
  }

  function petPoint() {
    if (!active) return null;
    return {
      x: actor.x, y: actor.y, scale: world.scale, moving: actor.speed > 13 * world.scale,
      airborne: actor.lift > 0 || grabId !== null || actor.clip === 'fly',
      available: socialAvailable && !typing, greeting_to: encounter.greetingTo ?? null,
      approaching: encounter.approaching ?? null, play_available: playAvailable, yaw: actor.yaw,
      ball_reach:animal.ballReach, is_duck: animal.species === '鸭', running: !actor.runTired && actor.clip === 'run' && actor.speed > 95 * world.scale,
      aerial_clear: !crossesInput(actor, toy, inputZone), intercept: brain.state.intent === 'intercept',
      ball_drive: world.petPersonality.ballDrive, agility: world.petPersonality.agility, ball_interest: yarnInterest.value, want_yarn: wantsYarn, keeps_yarn: keepsYarn
    };
  }

  function areas() {
    const clear = !coversInput(actor, inputZone);
    return {
      slot,
      grab: active && clear ? grabArea() : null,
      context: frame?.visible && clear ? contextArea() : null
    };
  }

  // CSS-pixel rectangle (inside the shared overlay) that this pet may paint into.
  function region(ox, oy, dpr) {
    const k = nearestDisplay(actor.x, actor.y).scale / dpr;
    const height = animal.ballReach ? 207 + Math.max(93, 88 * drawScale) : 300;
    return {x: (actor.x - ox) / dpr - 180 * k, y: (actor.y - oy) / dpr - 207 * k, w: 360 * k, h: height * k, k};
  }

  function renderInterval() {
    const cursor = world.rawCursor;
    const quiet = Math.hypot(cursor.x - actor.x, cursor.y - actor.y) > 120 * world.scale &&
      cursor.speed < 32 && !frame.typing_active;
    return napping && actor.clip === 'sleep' && quiet ? 1000 / 15 : 0;
  }

  function canRender() {
    return Boolean(pose && frame?.visible);
  }

  function render(ctx, ox, oy, dpr) {
    const area = region(ox, oy, dpr);
    const {k} = area;
    const ds = drawScale * k;
    const x = (actor.x - ox) / dpr, y = (actor.y - oy) / dpr;
    ctx.save();
    try {
      ctx.beginPath();
      ctx.rect(area.x, area.y, area.w, area.h);
      ctx.clip();
      if (typingBlend > 0) {
        drawDesktopKeyboard(ctx, x, y, actor.yaw, ds, typingBeat, animal.species, smoothstep(0, 1, typingBlend));
      }
      const mouth = playJob?.slot === slot && yarnIsCarried() ? yarnInMouth(animal, pose) : null;
      if (mouth) {
        const lifted = yarnCarryWeight(playJob);
        const drawBall = () => drawYarnBall(ctx,
          x + mix((toy.x - actor.x) / dpr, mouth.x * ds, lifted),
          y + mix((toy.y - actor.y) / dpr, mouth.y * ds, lifted),
          mix(0.72 * k, carriedBallScale * ds, lifted), toy.spin, false);
        const behindPet = mouth.behind || lifted < 0.72;
        if (behindPet) drawBall();
        animal.draw(ctx, x, y, ds, pose, false, decoration, gpuSamples);
        if (!behindPet) drawBall();
      } else {
        animal.draw(ctx, x, y, ds, pose, false, decoration, gpuSamples);
      }
      if (musicBlend > 0.02 && !typing && !typingPrep && !napping && !playJob && !encounter.active && actor.lift <= 0) {
        drawDesktopMusicNotes(ctx, x, y, ds, world.simTime + slot * 0.22, musicBlend);
      }
    } finally {
      ctx.restore();
    }
  }

  function init(first) {
    frame = first;
    active = frame.visible && !frame.paused;
    loadSlot();
    const {cursor_x: x, cursor_y: y} = frame;
    const display = nearestDisplay(x, y);
    const width = display.workRight - display.workLeft;
    const height = display.workBottom - display.workTop;
    Object.assign(actor, workPoint(display, display.workLeft + (0.61 - slot * 0.07) * width, display.workTop + (0.67 - slot * 0.025) * height));
    Object.assign(toy, workPoint(display, actor.x + 146 * display.scale, actor.y + 34 * display.scale));
    actor.yaw = Math.atan2(toy.x - actor.x, toy.y - actor.y);
    Object.assign(world.rawCursor, {x, y});
    pose = behavior.evaluate(0);
  }

  function onStorage(event) {
    if (!frame?.ready || (event.key !== rosterKey && event.key !== profileKey(roster.enabled[slot]))) return;
    loadSlot();
  }

  return {
    slot, primary, screenToy, init, update, canRender, render, renderInterval, region, areas, petPoint, wantsForeground, receiveForeground,
    pointerDown, contextAt, releaseGrab, onStorage, playVoice, yarnMotion, yarnIsCarried, yarnHitArea, handleYarnEvent,
    get decision() { return brain.state; }, get typing() { return typing; },
    nearestDisplay, get grabId() { return grabId; }, get actor() { return actor; }
  };
}

import {playsBall} from '../animals/ball-play.js';
import {isThrowing} from '../animals/roll.js';
import {chasePose} from '../behavior/cat-mouse.js';
import {preferredCorner} from '../ecology/territory.js';
import {activityRate} from '../ecology/rhythm.js';
import {createCompanionship, applyAttention} from '../behavior/companionship.js';
import {graphFor, readParameters, passiveSignals} from '../behavior/graph.js';
import {createBrain} from '../behavior/brain.js';
import {createCareStore} from '../behavior/care.js';
import {createFoodRequest} from '../behavior/food-request.js';
import {drawFoodBubble} from '../engine/render/treat.js';
import {clinginess} from '../engine/clingy.js';
import {animals} from '../animals/catalog.js';
import {createPoseLayer} from '../engine/runtime.js';
import {createPetThrow} from '../engine/pet-throw.js';
import {readOutfit} from '../accessories/catalog.js';
import {camouflage} from './camouflage.js';
import {createDecoration} from '../accessories/render.js';
import {clamp, follow, mix, SE, smoothstep, TAU, wrapAngle} from '../engine/math.js';
import {createBall, dragBall, throwBall, updateBall} from '../toys/ball.js';
import {getBallSpec} from '../lan/balls.js';
import {drawDesktopBall} from './toy-render.js';
import {inPetGrabArea, petGrabArea, userFacingYaw} from '../playground/pet-grab.js';
import {applySinged,createGreetingScorch,greetingFire,sceneDuration,swallowAt} from '../behavior/antics/surprises.js';
import {createEnsemble} from '../behavior/antics/ensemble.js';
import {roleMotion, rolePose, propPosition, drawEventFx} from '../behavior/antics/choreography.js';
import {createTypingLoad, tiredTyping} from '../behavior/antics/overload.js';
import {antics, createJournal} from '../behavior/antics/journal.js';
import {createHunt, startled, tailTip} from '../behavior/antics/hunt.js';
import {ballAccident, driveStunt, moveStunt, startStunt, stuntPose} from '../behavior/antics/ball.js';
import {createDesktopActions} from './actions.js';
import {createDuckPetting} from '../playground/duck-petting.js';
import {createFrogPetting} from '../playground/frog-petting.js';
import {createHamsterPetting} from '../playground/hamster-petting.js';
import {chooseInterestPoint, desktopInterestPoints} from '../playground/curiosity.js';
import {drawDesktopMusicNotes, swayToDesktopMusic} from './music.js';
import {createPetNap, yarnTouchesPet} from '../playground/nap.js';
import {createDesktopIdleFacing, createDesktopObservation, isDesktopIdle} from './observation.js';
import {createDesktopRoutine} from './routine.js';
import {footprint,quietSpot,crossingWeight} from './desktop-density.js';
import {ballTypeKey, behaviorKey, defaultDesktopAnimal, playZoneKey, profileKey, readDesktopBall, readDesktopProfile, readPetBehavior, readPetSessionState, readPlayZone, readRoster, rosterKey, writePetBehavior, writePetSessionState} from './profile.js';
import {createNavigator} from './navigation.js';
import {bounceBallInPlayZone, clampToPlayZone, distanceToPolygonEdge, playZoneCenter, pointInPolygon, randomPointInPlayZone} from './play-zone.js';
import {pickDesktopBall} from './ball-target.js';
import {createPetSocial, petSpacing, socialCuriosity, steerAroundPeers} from '../playground/social.js';
import {createDesktopYarnPlay, desktopYarnBounds, desktopYarnOpenEdges, desktopYarnPose, desktopYarnPursuit, moveDesktopYarnAerial} from './yarn-play.js';
import {aerialLeap} from '../behavior/play.js';
import {createYarnCue, createYarnInterest, visibleYarnCue} from './yarn-interest.js';
import {carriedBallScale, createYarnPoseLayer, strikeTime, swatTime, yarnNoticeRadius, yarnCarryWeight, yarnChaseGuide, yarnInMouth, yarnPlayGuide} from '../toys/yarn-play.js';
import {desktopTypingPose, drawDesktopKeyboard, typingTailSide, wagDesktopTail, withinDesktopTypingRange} from './typing.js';
import {createScreenToy} from './screen-toy.js';
import {companionTarget, coversInput, crossesInput, desktopInputZone, routeAroundInput} from './input-avoidance.js';
import {sfx} from '../lan/sfx.js';

// Both desktop hosts run the same simulation. Slot zero coordinates the shared ball.
export function createPet(host, slot) {
  let care = createCareStore('default');
  let brain = createBrain(care);
  let foodRequest = createFoodRequest();
  let feedingUntil = 0;
  let eatingTreat = false;
  let wasEatingTreat = false;
  let gatheredBowl = null;
  let sessionSaveTimer = 0;
  let lockedBallId = null;
  let lockedBallUntil = 0;
  let extraStrikeAt = -10;
  let pendingExtraHit = null;
  let extraAction = null;
  function stopExtra() {
    extraAction?.ticket?.cancel();
    extraAction = null;
  }
  function steerExtra(ball) {
    if (extraAction.antic_id === 'skid') return;
    pendingExtraHit = {id:ball.id, vx:ball.vx, vy:ball.vy, steering:true};
  }
  let extraPounceReadyAt = 0;
  let fastRunTime = 0;
  let runningFast = false;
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
    toy, allowIdleBallPlay: false, managedBallInterest: true, requirePounceRunUp: true,
    rawCursor: {x: 0, y: 0, speed: 0},
    bounds(x, y) {
      const screen = nearestDisplay(x, y);
      const p = {x: clamp(x, screen.left, screen.right - 1), y: clamp(y, screen.top, screen.bottom - 1)};
      if (playZone && grabId === null && actor.lift <= 0 && inPlayZone) {
        return clampToPlayZone(p.x, p.y, playZone, 1.5);
      }
      return p;
    }
  };
  let animal = animals.find(entry => entry.id === defaultDesktopAnimal);
  let behavior = animal.createBehavior(animal, world);
  let {actor} = behavior;
  let decoration = null, adaptColor;
  const routine = createDesktopRoutine();
  let actions = createDesktopActions();
  let gate = graphFor(animal.species).createGate();
  let graphSpecies;
  let nearbyBall = false, invitedByPeer = false, clicked = false;
  function parameters() {
    return {...readParameters({actor,care,traits:world.petPersonality,species:animal.species,scale:world.scale,
      working:frame?.typing_active,nearby:nearbyBall,music:frame?.music_playing,social:{invited:invitedByPeer}}),
      ...passiveSignals(frame?.peers ?? [],slot,profileId,singed),
      time:world.simTime,click:clicked,candidates:brain.candidates};
  }
  function allow(id) {
    return gate.test(id,parameters(),world.simTime);
  }
  world.hasMotionGraph = entry => entry === animal;
  const running = new Set();
  function sustained(id,active) {
    if (!active) {
      running.delete(id);
      gate.leave(id);
      return false;
    }
    if (!gate.test(id,parameters(),world.simTime,{continuous:true,current:running.has(id)})) {
      running.delete(id);
      return false;
    }
    if (!running.has(id)) gate.commit(id,world.simTime);
    running.add(id);
    return true;
  }
  function onEntry(id,active) {
    if (!active) { gate.leave(id); return false; }
    if (!gate.test(id,parameters(),world.simTime,{continuous:true})) return false;
    gate.commit(id,world.simTime);
    return true;
  }
  const duckPetting = createDuckPetting();
  const frogPetting = createFrogPetting();
  const hamsterPetting = createHamsterPetting();
  let yarnInterest = createYarnInterest();
  const observation = createDesktopObservation();
  const idleFacing = createDesktopIdleFacing();
  const yarnCue = createYarnCue();
  const nap = createPetNap();
  let storage;
  try { storage = globalThis.localStorage; } catch { /* session only */ }
  const journal = createJournal({storage, graphForPet:graphFor, random:host.anticRandom, percent:() => roster.anticPercent,
    takeTrigger:(pet,id) => pet.pet_id === profileId ? gate.take(id,world.simTime) : host.takeTrigger?.(pet.pet_id,id),
    parameters:pet => pet.pet_id === profileId ? parameters() : host.parametersFor?.(pet.pet_id) ?? pet});
  const ensemble = primary ? createEnsemble(journal) : null;
  let performanceRole, performanceEvent, groupEvent, bedEvent, pouchEvent, menuOpen = false, requestSpit = false;
  const checkGreetingScorch = createGreetingScorch();
  let singed = null;
  const typingLoad = createTypingLoad(journal);
  const yarnPlay = createDesktopYarnPlay(Math.random, journal);
  let hunt, anticsBlocked = false;
  const gazePose = createPoseLayer();
  const wagPose = createPoseLayer();
  const typingPose = createPoseLayer(0.25);
  const musicPose = createPoseLayer(0.30);
  let yarnPose = createYarnPoseLayer();
  const screenYarnPose = createYarnPoseLayer();
  let frame;
  let pose;
  let grabId = null;
  const petThrow = createPetThrow();
  let activity = 'rest';
  let wanderTarget = null, wanderPath;
  let lastInterestPoint;
  let densityMap,occupancy=0,passThrough=false,underText=0,nextSpotCheck=0;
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
  let typingDuration = 0;
  let typingSide;
  let inputZone;
  let quickWagAt = -10;
  let mouseTapUntil = 0;
  let lastClickSerial;
  let foregroundBounds;
  let wasBeingPetted = false;
  let nextForegroundSample = 0;
  let social = createPetSocial(slot);
  let companionsAI;
  function resetSocial(id) {
    ensemble?.cancel();
    groupEvent = bedEvent = pouchEvent = performanceEvent = performanceRole = null;
    singed = null;
    requestSpit = false;
    typingLoad.reset();
    hunt?.cancel();
    stopExtra();
    hunt = createHunt(id, journal);
    companionsAI = createCompanionship(id, {storage, catMouse:true});
    social = createPetSocial(slot);
    encounter = {};
    socialAvailable = false;
  }
  let encounter = {};
  let socialAvailable = false;
  let curiosity = 0;
  let rhythm = 1, nextRhythm = 0;
  let profileId;
  let behaviorMode = {stayInPlace: false, followMouse: true};
  let ballSpec = readDesktopBall();
  let playZone = readPlayZone();
  let inPlayZone = false;
  let zoneEntryTarget = null;
  const firstFlight = 9 + slot * 2;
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
      care = createCareStore(id);
      graphSpecies = undefined;
      foodRequest = createFoodRequest();
      if (actor.mode === 'beg') behavior.selectMode('follow');
      feedingUntil = 0;
      typing = false;
      pauseUntil = 0;
      lastInput = undefined;
      yarnInterest = createYarnInterest();
      wakeRecoveryPending = false;
      wasVocal = false;
      wasPurring = false;
      resetSocial(id);
      profileId = id;
    }
    drawScale = 1.18 * roster.size / 100;
    behaviorMode = readPetBehavior();
    playZone = readPlayZone();
    inPlayZone = Boolean(playZone && grabId === null && actor.lift <= 0 && pointInPolygon(actor.x, actor.y, playZone));
    zoneEntryTarget = null;
    applyProfile(readDesktopProfile(id));
    if (primary) host.syncCount?.(roster.enabled.length);
  }

  function getBehaviorMode() {
    return {...behaviorMode};
  }

  function applyBehaviorMode(mode) {
    behaviorMode = mode;
    if (behaviorMode.stayInPlace) {
      wanderTarget = null;
      inspection = null;
      activity = 'rest';
      actor.autoPlay = false;
      actor.returning = false;
      world.pointer = null;
      world.directMove = false;
      routine.setDown();
      if (['walk', 'jog', 'run', 'fly'].includes(actor.clip) || actor.mode === 'fly') {
        behavior.selectMode('follow');
      }
    } else if (!behaviorMode.followMouse && activity === 'mouse') {
      activity = 'rest';
      world.pointer = null;
      world.directMove = false;
      routine.setDown();
    }
    return {...behaviorMode};
  }

  function setBehaviorMode(next) {
    return applyBehaviorMode(writePetBehavior(next));
  }

  function applyProfile(profile) {
    const next = animals.find(entry => entry.id === profile.animalId) ?? animal;
    if (next.createBehavior !== animal.createBehavior) {
      releaseGrab();
      const {x, y, yaw} = actor;
      resetSocial(profileId);
      behavior = next.createBehavior(next, world);
      actor = Object.assign(behavior.actor, {x, y, yaw});
      routine.setDown();
      activity = 'rest';
      wanderTarget = null;
      typing = false;
      typingPose.reset();
      musicPose.reset();
      quickWagAt = -10;
      mouseTapUntil = 0;
      napping = false;
      nap.reset();
      actions.reset();
      stopExtra();
      playJob = null;
      yarnPlay.finish(0);
      fastRunTime = 0;
      runningFast = false;
      wasBeingPetted = false;
      world.pointer = null;
    }
    animal = next;
    if (graphSpecies !== animal.species) {
      graphSpecies = animal.species;
      const graph = graphFor(graphSpecies);
      running.clear();
      gate = graph.createGate(Math.random,world.simTime);
      actions = createDesktopActions(Math.random,graph,gate);
      brain = createBrain(host.memoryFor?.(profileId) ?? care,graph,Math.random,gate);
    }
    nextRhythm = 0;
    world.petPersonality = profile.personality;
    curiosity = socialCuriosity(profile.personality, profileId, next.id);
    behavior.setPersonality?.(profile.personality);
    actor.ballInterest = yarnInterest.value;
    routine.setPersonality(profile.personality);
    const outfit=readOutfit(animal,profile.outfit);
    decoration=createDecoration(animal,outfit);
    adaptColor=animal.id==='chameleon'?camouflage(animal,outfit,decoration):null;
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

  function canCrossDisplay(from, to) {
    if (from === to) return true;
    const seen = new Set([from]);
    const pending = [from];
    for (const current of pending) {
      for (const next of frame.displays) {
        if (seen.has(next) || !crossing(current, next, {x: next.left, y: next.top})) continue;
        if (next === to) return true;
        seen.add(next);
        pending.push(next);
      }
    }
    return false;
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

  function preferOpenSpace(display,goal) {
    return quietSpot(densityMap,actor,goal,{
      scale:world.scale, zone:playZone, input:inputZone, cursor:world.rawCursor,
      peers:frame.peers, bounds:(x,y)=>workPoint(display,x,y)
    });
  }

  function pickWanderTarget(display) {
    if (playZone) return randomPointInPlayZone(playZone, Math.random, 18 * world.scale);
    const yarn = primary && !playJob && world.dragId === null && Math.hypot(toy.vx, toy.vy) < 30 * world.scale ?
      {x: toy.x, y: toy.y} : null;
    const points = desktopInterestPoints(actor, display, foregroundBounds, yarn, world.scale);
    if (animal.species === '仓鼠') points.push(preferredCorner(profileId, roster.enabled, display, world.scale));
    return chooseInterestPoint(actor, {
      points,
      bounds: (x, y) => workPoint(display, x, y), scale: world.scale, curiosity, previous: lastInterestPoint
    });
  }

  function rollYarn(display, dt) {
    const {scale} = display;
    Object.assign(world, desktopYarnBounds(display));
    const speed = Math.hypot(toy.vx, toy.vy);
    if (speed === 0) yarnThrown = false;
    if (world.dragId !== null || speed === 0) return;
    const spec = getBallSpec(ballSpec.ballType);
    if (!yarnThrown) {
      const roll = Math.min(1, 230 * (spec.inertia ?? 1) * scale / speed) * Math.exp(-0.55 * (spec.dragMul ?? 1) * dt);
      toy.vx *= roll;
      toy.vy *= roll;
    }
    const openEdges = desktopYarnOpenEdges(display, frame.displays, toy.x, toy.y);
    updateBall(toy, {...world, scale, openEdges, ballDragMul: spec.dragMul, ballBounce: spec.bounce}, dt);
    if (playZone) bounceBallInPlayZone(toy, playZone);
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
    let targetX = x + yarnOffset.x, targetY = y + yarnOffset.y;
    if (playZone) ({x: targetX, y: targetY} = clampToPlayZone(targetX, targetY, playZone));
    const current = nearestDisplay(toy.x, toy.y);
    const candidate = nearestDisplay(targetX, targetY);
    const display = canCrossDisplay(current, candidate) ? candidate : current;
    const bounds = desktopYarnBounds(display);
    const openEdges = desktopYarnOpenEdges(display, frame.displays, targetX, targetY);
    Object.assign(world, bounds);
    dragBall(toy, {...bounds, scale: display.scale, openEdges}, targetX, targetY, now);
    if (playZone && !pointInPolygon(toy.x, toy.y, playZone)) {
      Object.assign(toy, clampToPlayZone(toy.x, toy.y, playZone));
    }
  }

  function handleYarnEvent({phase, x, y}) {
    const now = performance.now();
    if (phase === 'start' && world.dragId === null) {
      ensemble?.releaseBall('primary');
      yarnOffset = {x: toy.x - x, y: toy.y - y};
      world.dragId = 'yarn';
      toy.dragTrail = [{x: toy.x, y: toy.y, t: now}];
      toy.vx = toy.vy = 0;
    } else if (world.dragId === 'yarn') {
      if (phase === 'release') moveHeldYarn(x, y, now);
      else toy.dragTrail = [];
      throwBall(toy, now, getBallSpec(ballSpec.ballType));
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
    if (behaviorMode.stayInPlace) {
      activity = 'rest';
      wanderTarget = null;
      inspection = null;
      actor.autoPlay = false;
      actor.returning = false;
      world.pointer = null;
      world.directMove = false;
      if (pendingDizzy && animal.species === '猫') {
        pendingDizzy = false;
        behavior.playAction(actions.react(animal, 'spinFall'));
        return;
      }
      const resting = actor.clip === 'sleep' || actor.clip === 'lieDown' || actor.clip === 'wake';
      const cue = actions.advance(dt, animal, actor.speed < 12 * world.scale && !resting, parameters);
      if (cue === 'follow') behavior.selectMode('follow');
      else if (cue) {
        if (behavior.playAction) behavior.playAction(cue);
        else behavior.selectMode(cue);
      }
      return;
    }
    if (actor.mode === 'fly' || actor.clip === 'fly') return;
    // Re-evaluate when scrolling or switching windows has covered a resting
    // spot. Commit to the new walk instead of chasing one-frame changes.
    if (densityMap && world.simTime>=nextSpotCheck && !pendingDizzy) {
      const settling = activity!=='wander' || !wanderTarget;
      if (settling && underText>0.55 && (activity!=='mouse' || actor.speed<12*world.scale)) {
        nextSpotCheck=world.simTime+1.5;
        const goal=preferOpenSpace(display,null);
        if (goal) {
          actions.reset();
          inspection=null;
          actor.autoPlay=actor.returning=false;
          behavior.selectMode('follow');
          routine.startWalk();
          activity='wander';
          wanderTarget={...goal,relocating:true};
        }
      } else if (!settling && footprint(densityMap,wanderTarget,world.scale)>46) {
        nextSpotCheck=world.simTime+1.5;
        const goal=preferOpenSpace(display,wanderTarget);
        if (goal!==wanderTarget) wanderTarget={...goal,relocating:true};
      }
    }
    const arrivalRadius = wanderTarget?.relocating ? 12 : 28;
    const arrived = wanderTarget && Math.hypot(wanderTarget.x - actor.x, wanderTarget.y - actor.y) <= arrivalRadius * world.scale;
    let next = routine.advance(dt, {
      arrived, activityRate:rhythm, allow, driven:gate.driven,
      performing: actions.playing || Boolean(inspection)
    });
    if (!behaviorMode.followMouse && next === 'mouse') {
      routine.setDown();
      next = 'rest';
    }
    if (brain.state.intent === 'rest' && next === 'wander' && !wanderTarget?.relocating) {
      routine.setDown();
      next = 'rest';
    }
    if (next !== activity) {
      if (actions.playing || actor.mode === 'sit') {
        actions.reset();
        behavior.selectMode('follow');
      }
      inspection = activity === 'wander' && next === 'rest' && arrived && wanderTarget.feature ?
        {feature:wanderTarget.feature, since:world.simTime, acted:false} : null;
      if (inspection) lastInterestPoint = wanderTarget;
      activity = next;
      actor.autoPlay = false;
      actor.returning = false;
      wanderTarget = activity === 'wander' ? preferOpenSpace(display,pickWanderTarget(display)) : null;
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
        brain.feedback('explored');
        inspection = null;
        behavior.selectMode('follow');
      }
      if (pendingDizzy && animal.species === '猫') {
        pendingDizzy = false;
        behavior.playAction(actions.react(animal, 'spinFall'));
        return;
      }
      const resting = actor.clip === 'sleep' || actor.clip === 'lieDown' || actor.clip === 'wake';
      const cue = actions.advance(dt, animal, actor.speed < 12 * world.scale && !resting, parameters);
      if (cue === 'follow') behavior.selectMode('follow');
      else if (cue) {
        world.pointer = null;
        if (behavior.playAction) behavior.playAction(cue);
        else behavior.selectMode(cue);
      }
      if (actions.playing) return;
    }
    world.pointer = null;
    if (activity === 'mouse' && behaviorMode.followMouse) {
      // Stop roughly one ball diameter (~36px * scale) clear of the cursor (~72px center-to-cursor).
      const standoff = 72 * cursorDisplay.scale;
      const dx = actor.x - raw.x, dy = actor.y - raw.y;
      const dist = Math.hypot(dx, dy);
      if (display === cursorDisplay && dist <= standoff + 12 * cursorDisplay.scale) {
        world.pointer = null;
        world.directMove = false;
        if (actor.speed < 10 * world.scale) facePoint(raw, dt, 4.2);
      } else {
        const ux = dist > 1 ? dx / dist : Math.sin(actor.yaw + Math.PI);
        const uy = dist > 1 ? dy / dist : Math.cos(actor.yaw + Math.PI);
        const desired = workPoint(cursorDisplay, raw.x + ux * standoff, raw.y + uy * standoff);
        const target = playZone ? clampToPlayZone(desired.x, desired.y, playZone, 16 * world.scale) : desired;
        if (playZone && Math.hypot(target.x - actor.x, target.y - actor.y) <= 18 * world.scale) {
          world.pointer = null;
          world.directMove = false;
          if (actor.speed < 10 * world.scale) facePoint(raw, dt, 4.2);
        } else {
          world.pointer = playZone ? target : followTarget(display, cursorDisplay, target);
          world.directMove = true;
        }
      }
    } else if (activity === 'wander') {
      world.pointer = wanderTarget;
      if(playZone && inPlayZone && wanderTarget) {
        if(wanderPath?.goal!==wanderTarget || wanderPath.zone!==playZone) {
          const nav=createNavigator({zone:playZone,clearance:1});
          // Prefer turns with enough room for the species' stopping radius.
          const wide=createNavigator({zone:playZone,clearance:15*world.scale});
          const points=wide.findPath(actor,wanderTarget)??nav.findPath(actor,wanderTarget);
          wanderPath={goal:wanderTarget,zone:playZone,nav,points,index:1};
        }
        const path=wanderPath;
        if(!path.points) {
          world.pointer=null;
          wanderTarget=null;
          routine.setDown();
        } else {
          while(path.index+1<path.points.length && path.nav.clear(actor,path.points[path.index+1])) path.index++;
          if(path.index<path.points.length-1) world.pointer=path.points[path.index];
        }
      }
      world.directMove = true;
      if (onEntry('fly',animal.species === '鸭' && actor.clip === 'run' && wanderTarget?.feature?.kind === 'edge' &&
          Math.hypot(wanderTarget.x - actor.x, wanderTarget.y - actor.y) > 205 * world.scale &&
          world.simTime >= firstFlight)) {
        behavior.selectMode('fly', wanderTarget);
      }
    }
  }

  function rideArea(item,p) {
    const d=nearestDisplay(item.x,item.y),k=p.scale;
    return {zone:playZone,bounds:{left:d.workLeft+56*k,right:d.workRight-56*k,
      top:d.workTop+118*k,bottom:d.workBottom-22*k}};
  }

  function fitsEvent(scene) {
    const duration = sceneDuration(scene);
    const steps=scene.id==='bicycle'?64:12;
    const hold=scene.id==='cheekPouch'?scene.spit_at-swallowAt:0;
    for (let step=0; step<=steps; step++) {
      const t=(duration-hold)*step/steps;
      const sample = {...scene,t:t>=swallowAt?t+hold:t};
      const prop = propPosition(sample);
      if (prop) {
        const area = nearestDisplay(prop.x,prop.y);
        if (prop.x < area.workLeft || prop.x >= area.workRight ||
            prop.y < area.workTop || prop.y >= area.workBottom ||
            (playZone && !pointInPolygon(prop.x,prop.y,playZone))) return false;
      }
      for (let i=0;i<scene.cast.length;i++) {
        const r = roleMotion(sample,i);
        const area = nearestDisplay(r.x,r.y);
        if (r.bike && (r.x<area.workLeft+56*r.scale || r.x>area.workRight-56*r.scale ||
            r.y<area.workTop+118*r.scale || r.y>area.workBottom-22*r.scale)) return false;
        if (r.x < area.workLeft+23*r.scale || r.x > area.workRight-23*r.scale ||
            r.y < area.workTop+(65+r.lift)*r.scale || r.y > area.workBottom-8*r.scale ||
            (playZone && !pointInPolygon(r.x,r.y,playZone))) return false;
      }
    }
    return true;
  }

  function advanceEvent(dt,blocked,carrying) {
    const previous = performanceEvent;
    if (primary) {
      const self = petPoint(false);
      self.antics_blocked ||= blocked;
      const balls = [...(frame.extra_balls ?? [])];
      if (!carrying && ballSpec.visible !== false) balls.push({x:toy.x,y:toy.y,vx:toy.vx,vy:toy.vy,id:'primary',ballType:ballSpec.ballType,
        held:world.dragId !== null});
      groupEvent = ensemble.advance(dt,{pets:[self,...frame.peers],balls,furnishings:frame.furnishings,rideArea,requireAck:true,fits:fitsEvent,
        blocked:frame.typing_active || Boolean(frame.treat) || carrying});
      bedEvent = ensemble.bedVisit;
      pouchEvent = ensemble.pouchVisit;
      if (groupEvent?.invited && playJob &&
          (playJob.slot===slot ? profileId : frame.peers.find(p=>p.slot===playJob.slot)?.pet_id)===groupEvent.cast[0].pet_id) {
        yarnPlay.finish(0.3);
        playJob = null;
      }
      if (groupEvent?.ball?.id === 'primary') {
        const prop = propPosition(groupEvent);
        if (prop) Object.assign(toy,prop,{vx:0,vy:0});
        if (playJob) {
          yarnPlay.finish(0.3);
          playJob = null;
        }
      }
    } else {
      const leader=frame.peers.find(p => p.slot === 0);
      groupEvent=leader?.group_event;
      bedEvent=leader?.bed_event;
      pouchEvent=leader?.pouch_event;
    }
    const match=p=>p.pet_id===profileId && p.species===animal.species;
    const event=[groupEvent,bedEvent,pouchEvent].find(event=>event?.cast.some(match));
    const index=event?.cast.findIndex(match)??-1;
    const starting=previous?.id!==event?.id;
    const interrupted=event?.invited ? grabId!==null || actor.lift>0 || encounter.hidden : blocked;
    if (interrupted || index < 0 || (starting && event.t > 0.3)) {
      performanceRole = performanceEvent = null;
      requestSpit = false;
      if (previous) {
        behavior.resetFeet();
        actor.speed = actor.turnRate = 0;
        routine.setDown();
        activity = 'rest';
        wanderTarget = null;
      }
      return false;
    }
    if (starting) {
      stopExtra();
      hunt.cancel();
      typingLoad.reset();
      actions.reset();
      if (event.invited) {
        napping=false;
        nap.reset();
        typing=false;
        typingPose.reset();
        feedingUntil=0;
        eatingTreat=false;
        screenToy.clear();
      }
      behavior.selectMode('follow');
      behavior.resetFeet();
      // Discard the pre-contact blend so it cannot replay on landing.
      yarnPose = createYarnPoseLayer();
      encounter = {};
      inspection = null;
      world.pointer = null;
      world.directMove = false;
      if (primary && playJob?.slot === slot) {
        yarnPlay.finish(0.3);
        playJob = null;
      }
    }
    socialAvailable = playAvailable = wantsYarn = keepsYarn = runningFast = false;
    anticsBlocked = false;
    const r = roleMotion(event,index);
    if (r.soot && !performanceRole?.soot) {
      singed = {since:world.simTime-r.since,heat:r.heat,duration:r.sootDuration};
    }
    performanceEvent = event;
    performanceRole = r;
    if (!r.holding) requestSpit = false;
    Object.assign(actor,world.bounds(r.x,r.y),{yaw:r.yaw,speed:0,turnRate:0});
    pose = rolePose(animal,r,event.t);
    if (starting && index === 0 && !event.invited) gate.emit(event.id,world.simTime,parameters());
    pose = gate.player.apply(animal,pose,world.simTime,r.hidden);
    if (!r.soot) updateSingedPose();
    if (r.visitTime>=0 && r.visitTime<3.1) {
      if (r.visit==='kibble') care.eatFromBowl(dt/3.1);
      if (r.visit==='fountain' || r.visit==='bubbleTub') care.pet(dt);
    }
    care.advance(dt,{resting:Boolean(r.resting && r.visitTime>=0 && r.weight>0),playing:!r.resting,active:true});
    return true;
  }

  function updateSingedPose() {
    if (!encounter.hidden && !performanceRole?.hidden) {
      singed = checkGreetingScorch(frame.peers,animal,actor,pose,world.scale,world.simTime) ?? singed;
    }
    if (!singed) return;
    const age = world.simTime-singed.since;
    if (age >= singed.duration) singed = null;
    else applySinged(pose,animal.species,age,singed.heat,singed.duration);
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
    clicked = Boolean(click);
    gate.observe(frame.peers,{pet_id:profileId,x:actor.x,y:actor.y,hidden:encounter.hidden},world.simTime,parameters());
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
    if (isThrowing(actor)) {
      socialAvailable = playAvailable = wantsYarn = keepsYarn = runningFast = false;
      anticsBlocked = true;
      passThrough = false;
      inPlayZone = Boolean(playZone && actor.lift <= 0 && pointInPolygon(actor.x, actor.y, playZone));
      behavior.update(dt);
      pose = behavior.evaluate(dt);
      updateSingedPose();
      care.advance(dt, {active:actor.lift <= 0});
      return;
    }
    const yawBefore = actor.yaw;
    const keyboardRate = frame.typing_rate;
    const stay = behaviorMode.stayInPlace;
    const localMap=frame.density?.forDisplay(display);
    if(adaptColor) decoration=adaptColor(dt,localMap,actor,scale,grabId!==null);
    densityMap = stay ? null : localMap;
    occupancy = footprint(densityMap,actor,scale);
    underText = occupancy>=45 && grabId===null && actor.lift<=0 ? underText+dt : 0;
    const previouslyPassing=passThrough;
    passThrough=false;
    // A pinned pet already has a seat. Editor overlap still disables mouse hit areas.
    const atKeyboard = stay || (inRange && !inputCovered);
    if (stay && keyboardRate > 0 && actions.playing && grabId === null && actor.lift <= 0 &&
        !napping && !['jump','fly','sleep','lieDown','wake'].includes(actor.clip)) {
      actions.reset();
      behavior.selectMode('follow');
    }
    if (!playZone || grabId !== null || actor.lift > 0) {
      inPlayZone = false;
      zoneEntryTarget = null;
    } else if (!inPlayZone && pointInPolygon(actor.x, actor.y, playZone)) {
      const clearInside = !zoneEntryTarget ||
        distanceToPolygonEdge(actor.x, actor.y, playZone) >= 12 * scale ||
        Math.hypot(zoneEntryTarget.x - actor.x, zoneEntryTarget.y - actor.y) <= 16 * scale;
      if (clearInside) {
        inPlayZone = true;
        zoneEntryTarget = null;
      }
    }
    const outsideZone = Boolean(playZone && !stay && grabId === null && actor.lift <= 0 && !inPlayZone);
    const eventBlocked = stay || outsideZone || frame.typing_active || resuming || typing || inputCovered || napping ||
      grabId !== null || actor.lift > 0 || wasBeingPetted || feedingUntil > world.simTime || pendingDizzy ||
      screenToyBusy || actions.playing || Boolean(frame.treat) || yarnHeld || actor.mode === 'beg';
    if (advanceEvent(dt,eventBlocked,carrying)) return;
    // Wake a sleeper only when a genuinely quieter place is available.
    let moveNap=false;
    if (napping && underText>1 && world.simTime>=nextSpotCheck && !frame.typing_active) {
      moveNap=Boolean(preferOpenSpace(display,null));
      if (!moveNap) nextSpotCheck=world.simTime+2;
    }
    const napUpdate = nap.advance(dt, actor, {cursor: raw, scale: world.scale, species: animal.species,
      canDoze: occupancy<45 && !outsideZone && !typing && !playJob && !encounter.active && !actions.playing && !yarnHeld &&
        grabId === null && actor.lift <= 0 && !actor.autoPlay && ['idle','sit','pet','walk'].includes(actor.clip),
      allowDoze:() => allow('doze'), bumped:bumped || moveNap, held: grabId !== null || actor.lift > 0});
    napping = Boolean(napUpdate.active);
    if (napUpdate.enter || napUpdate.wake) {
      actions.reset();
      if (grabId === null) behavior.selectMode(napUpdate.enter ? 'sleep' : 'follow');
      if (napUpdate.wake) {
        brain.feedback('woke');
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
    const visibleCue = playsBall(animal.species) && !yarnHeld && !napping && !inputCovered && grabId === null && actor.lift <= 0 ?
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
    const ownJob = playsBall(animal.species) && playJob?.slot === slot ? playJob : null;
    const locked = ownJob && (ownJob.phase !== 'seek' || !ownJob.free_play);
    if (!primary && cue?.striker === slot && cue.id !== lastContact) {
      lastContact = cue.id;
      brain.feedback('contact');
    }
    const ballPresent = ballSpec.visible !== false && sharedYarn?.removed !== true && groupEvent?.ball?.id !== 'primary';
    const primaryBallEntry = ballPresent ? {
      id: 'primary', x: toy.x, y: toy.y, vx: toy.vx, vy: toy.vy,
      ballType: ballSpec.ballType, colorIdx: ballSpec.colorIdx,
      held: yarnHeld || carrying, hidden: false,
      freshCue: Boolean(visibleCue)
    } : null;
    const extraBallList = Array.isArray(frame.extra_balls) ? frame.extra_balls : [];
    const candidateBalls = !playsBall(animal.species) ? [] : extraAction?.ticket ? extraBallList.filter(ball => ball.id === extraAction.ballId) :
      primaryBallEntry ? [primaryBallEntry, ...extraBallList] : extraBallList;
    const picked = pickDesktopBall(actor, candidateBalls, {
      scale: world.scale,
      currentId: lockedBallId,
      lockedUntil: lockedBallUntil,
      time: world.simTime,
      peers: frame.peers,
      traits: world.petPersonality,
      playZone,
      pointInPolygon
    });
    lockedBallId = picked.ball?.id ?? null;
    lockedBallUntil = picked.lockedUntil;
    const targetExtraBall = picked.ball && picked.ball.id !== 'primary' ? picked.ball : null;
    const activeBall = targetExtraBall ?? toy;
    const activeBallSpeed = Math.hypot(activeBall.vx || 0, activeBall.vy || 0) / nearestDisplay(activeBall.x, activeBall.y).scale;
    const activeBallNearby = Boolean(picked.ball) &&
      Math.hypot(activeBall.x - actor.x, activeBall.y - actor.y) <= yarnNoticeRadius(drive) * keenness * world.scale;
    const extraCueId = targetExtraBall?.freshCue ? targetExtraBall.cueId : null;
    const yarnInZone = ballPresent && (!playZone || pointInPolygon(toy.x, toy.y, playZone));
    const targetInZone = Boolean(picked.ball) && (!playZone || pointInPolygon(activeBall.x, activeBall.y, playZone));
    const treat = frame.treat && frame.treat.remaining > 0 ? frame.treat : null;
    const treatInZone = Boolean(treat && (!playZone || pointInPolygon(treat.x, treat.y, playZone)));
    const hamster = animal.species === '仓鼠';
    const seekingTreat = sustained('food',treatInZone && !stay && !outsideZone && !typing && !inputCovered &&
      grabId === null && actor.lift <= 0 && !pendingDizzy && actor.mode !== 'fly' &&
      (hamster || !actions.playing) && !screenToyBusy && (!napping || care.hungry));
    if (seekingTreat && actions.playing) {
      actions.reset();
      behavior.selectMode('follow');
    }
    if (seekingTreat && napping) {
      napping = false;
      nap.reset();
    }
    const treatDist = seekingTreat ? Math.hypot(treat.x - actor.x, treat.y - actor.y) : Infinity;
    // Ground food starts a single pickup per bowl. A hand-fed pet already holds the seed.
    const groundSeed = hamster && seekingTreat && treat.fedSlot !== slot;
    // A paw 29 model units forward projects much closer on screen when facing the camera.
    const bowlDepth = groundSeed ? (treat.y-actor.y)/SE : 0;
    const bowlRange = groundSeed ? Math.hypot(treat.x-actor.x,bowlDepth) : Infinity;
    const atBowl = groundSeed && feedingUntil <= world.simTime && bowlRange <= (gatheredBowl === treat ? 46 : 36)*animal.bodyScale*scale;
    const bowlTarget = atBowl ? {x:treat.x,y:actor.y+bowlDepth} : null;
    if (gatheredBowl && (!atBowl || gatheredBowl !== treat)) {
      gatheredBowl = null;
      if (actor.mode === 'gather' || (actor.mode === 'eat' && !wasEatingTreat && feedingUntil <= world.simTime)) {
        behavior.selectMode('follow');
      }
    }
    eatingTreat = groundSeed ? atBowl && gatheredBowl === treat && actor.mode === 'eat' :
      seekingTreat && treatDist <= 50*scale;
    if (wasEatingTreat && !eatingTreat) {
      care.save();
      if (grabId === null && !napping && actor.mode === 'eat' && feedingUntil <= world.simTime) behavior.selectMode('follow');
      if (!treat) brain.feedback('fed');
    }
    wasEatingTreat = eatingTreat;
    const restFacts = {
      active: napping,
      enter: Boolean(napUpdate.enter),
      wake: Boolean(napUpdate.wake),
      canRest: !outsideZone && !stay && !typing && !inputCovered && !seekingTreat && grabId === null && actor.lift <= 0 &&
        !pendingDizzy && actor.mode !== 'fly' && !actions.playing && !screenToyBusy && !wasBeingPetted
    };
    // A shared ball job can belong to the cat. It must not suspend the hamster's vigilance.
    const cautious = companionsAI.cautious;
    const freeToReact = activity === 'rest' || activity === 'wander' || (cautious && activity === 'mouse');
    const socialCanRun = !stay && !frame.typing_active && !resuming && !outsideZone && !seekingTreat && grabId === null && actor.lift <= 0 && !yarnHeld && (!playJob || cautious) &&
      !screenToyBusy && !inputCovered && !actor.autoPlay && !pendingDizzy && !wasBeingPetted && !napping &&
      !typing && !actions.playing && freeToReact &&
      (actor.mode === 'follow' || actor.mode === 'sit') && onFeet;
    if (world.simTime >= nextRhythm) {
      rhythm = activityRate(animal.species, new Date().getHours());
      nextRhythm = world.simTime + 60;
    }
    const companions = companionsAI.prepare({time:world.simTime, actor, peers:frame.peers, species:animal.species,
      scale, traits:world.petPersonality, energy:care.energy, activityRate:rhythm,
      bounds:(x,y) => {
        const p = workPoint(display,x,y);
        return world.bounds(p.x,p.y);
      },
      shelter:frame.shelter,
      available:socialCanRun && !feedingUntil && !extraAction && !mouseTapUntil});
    const avoidPlay = companionsAI.cautious || Boolean(companions.scores.retreat && animal.species === '仓鼠');
    const socialOptions = {scale, curiosity, preferCat:animal.species === '鸭', encounterPeers:frame.peers};
    const socialPeek = social.peek(actor, companions.socialPeers, socialOptions);
    const socialFacts = {available: socialCanRun || social.holding, ...socialPeek};
    const exploreAvailable = !stay && !outsideZone && !seekingTreat && !napping && !typing && !inputCovered &&
      grabId === null && actor.lift <= 0 && !pendingDizzy && actor.mode !== 'fly' &&
      !actions.playing && !screenToyBusy && !wasBeingPetted;
    const exploreFacts = exploreAvailable ? {
      available: true, active: activity === 'wander' || Boolean(inspection),
      ready: activity === 'wander', interest: 0.55
    } : null;
    const feeding = feedingUntil > world.simTime || eatingTreat;
    if (feedingUntil && feedingUntil <= world.simTime) {
      feedingUntil = 0;
      if (grabId === null && !napping && !eatingTreat) behavior.selectMode('follow');
    }
    const careFacts = {
      hunger: care.hunger,
      energy: care.energy,
      affinity: care.affinity,
      canBeg: !stay && behaviorMode.followMouse && !outsideZone && !napping &&
        !typing && !frame.typing_active && !resuming && !inputCovered && !feeding && !treat && !playJob &&
        !yarnHeld && !mouseTapUntil && !extraAction && (!playZone || pointInPolygon(x, y, playZone)) &&
        grabId === null && actor.lift <= 0 && !pendingDizzy && actor.mode !== 'fly' &&
        !actions.playing && !screenToyBusy && !wasBeingPetted && (onFeet || actor.clip === 'beg') &&
        foodRequest.available(world.simTime, care)
    };
    anticsBlocked = Boolean(stay || frame.typing_active || resuming || outsideZone || feeding || seekingTreat ||
      inputCovered || napping || typing || grabId !== null || actor.lift > 0 || wasBeingPetted || pendingDizzy);
    const antic = animal.species === '青蛙' && hunt.prepare(world.simTime, actor, frame.peers, scale,
      socialCanRun && !anticsBlocked && !extraAction && !mouseTapUntil);
    nearbyBall = activeBallNearby;
    invitedByPeer = socialFacts.invited;
    const choice = brain.decide({antic, species:animal.species, music:frame.music_playing,
      time:world.simTime, actor, toy: activeBall, scale, traits:world.petPersonality, bounds:world.bounds,
      nearby:!napping && !stay && !outsideZone && !feeding && !seekingTreat && targetInZone && activeBallNearby && !(targetExtraBall ? targetExtraBall.held : (yarnHeld || carrying)),
      engaged:!avoidPlay && !napping && !stay && !outsideZone && !feeding && !seekingTreat && targetInZone && (targetExtraBall ? (interest.engaged || activeBallSpeed > 24 || Boolean(extraCueId)) : interest.engaged),
      cue:avoidPlay || napping || stay || outsideZone || feeding || seekingTreat || !targetInZone ? null : (targetExtraBall ? extraCueId : visibleCue?.id),
      blocked:outsideZone || feeding || seekingTreat || grabId !== null || actor.lift > 0 || pendingDizzy || actor.mode === 'fly' ||
        actions.playing || screenToyBusy,
      committed:!napping && !stay && !outsideZone && !feeding && !seekingTreat &&
        (locked || Boolean(extraAction && extraAction.ballId === targetExtraBall?.id)),
      working:!napping && !feeding && !seekingTreat && !outsideZone && (frame.typing_active || resuming),
      nearOwner:stay || inRange,
      cling:clinginess(world.petPersonality),
      rest: restFacts, companions, activityRate:rhythm, social: socialFacts, explore: exploreFacts, care: careFacts
    });
    const accompany = choice.intent === 'accompany' && !locked && !outsideZone;
    const reacting = !stay && !outsideZone && !locked && (choice.intent === 'watch' || choice.intent === 'evade');
    const chase = !avoidPlay && !stay && !outsideZone && targetInZone && (choice.intent === 'chase' || choice.intent === 'intercept');
    const chasingExtra = Boolean(targetExtraBall && chase && !locked && !activeBall.held && !inputCovered &&
      !napping && !feeding && !seekingTreat && !stay && !outsideZone);
    keepsYarn = playsBall(animal.species) && !targetExtraBall && !stay && !outsideZone && yarnInZone && interest.engaged && !yarnHeld && (chase || Boolean(locked));
    wantsYarn = keepsYarn && yarnNearby;
    playAvailable = playsBall(animal.species) && !avoidPlay && !stay && !outsideZone && !feeding && !seekingTreat && yarnInZone && !inputCovered && !napping && !yarnHeld && !typing && grabId === null && actor.lift <= 0 &&
      actor.mode !== 'fly' && !actions.playing && !encounter.active && !pendingDizzy && !screenToyBusy && !extraAction?.ticket &&
      (playJob?.slot === slot || onFeet);
    const fastThreshold = (animal.species === '鸭' ? 54 : 74) * world.scale;
    const movingFast = !actor.runTired && actor.speed > fastThreshold && ['walk', 'jog', 'run'].includes(actor.clip);
    fastRunTime = movingFast ? Math.min(2, fastRunTime + dt) : Math.max(0, fastRunTime - dt * 3);
    const isRunning = movingFast && fastRunTime >= (animal.species === '鸭' ? 0.28 : 0.34);
    runningFast = isRunning;
    if (primary) {
      const self = {slot, pet_id:profileId, species:animal.species, antics_blocked:anticsBlocked, x:actor.x, y:actor.y, yaw:actor.yaw, scale:world.scale, moving:actor.speed > 10 * world.scale,
        airborne:actor.lift > 0 || grabId !== null, play_available:playAvailable,
        ball_reach:animal.ballReach, is_duck:animal.species === '鸭', running:isRunning,
        aerial_clear: Boolean(animal.intercept) && !crossesInput(actor, toy, inputZone), intercept: brain.state.intent === 'intercept',
        ball_drive:drive, agility:world.petPersonality.agility, ball_interest:yarnInterest.value, want_yarn:wantsYarn, keeps_yarn:keepsYarn};
      const pets = [self, ...frame.peers];
      const invited = !playJob && !yarnHeld &&
        pets.some(pet => pet.want_yarn && pet.play_available && !pet.airborne) ? 'interested' : null;
      const result = yarnPlay.advance(dt, {
        toy, pets, cursor:workPoint(cursorDisplay, x, y), held:yarnHeld, invited,
        released: cue?.striker === null ? cue.id : null,
        land(x, y) {
          const candidate = nearestDisplay(x, y);
          const area = canCrossDisplay(yarnDisplay, candidate) ? candidate : yarnDisplay;
          const bounds = desktopYarnBounds(area);
          const point = {x:clamp(x, bounds.leftX + bounds.ballMargin, bounds.leftX + bounds.width - bounds.ballMargin),
            y:clamp(y, bounds.topY, bounds.bottomY)};
          return playZone ? clampToPlayZone(point.x, point.y, playZone) : point;
        }
      });
      playJob = result.job ?? null;
      if (result.launched) {
        yarnThrown = true;
        const striker = result.job.struck ?? result.job.slot;
        ensemble.struck('primary',pets.find(p => p.slot === striker)?.pet_id,toy);
        if (striker === slot) brain.feedback('contact');
        if (ballSpec.ballType === 'bouncy') {
          ballSpec = {...ballSpec, colorIdx: ((ballSpec.colorIdx ?? 0) + 1) % 5};
        }
        yarnCue.emit(world.simTime, Math.hypot(toy.vx, toy.vy) / yarnDisplay.scale, striker);
      }
    }
    const ownPlay = playsBall(animal.species) && playJob?.slot === slot && !(playJob.phase === 'stunt' && anticsBlocked) ? playJob : null;
    const strike = playsBall(animal.species) && playJob?.struck === slot ? playJob.strike_elapsed : null;
    const activePlay = Boolean(ownPlay || strike !== null);
    const joiningYarn = !activePlay && playJob?.phase !== 'stunt' && playAvailable && wantsYarn &&
      ((!playJob && speed > 14) || playJob?.free_play);
    const pouncing = ownPlay?.phase === 'pounce' && Boolean(animal.intercept) && !crossesInput(actor, toy, inputZone);
    if (extraAction && (!chasingExtra || activePlay || extraAction.ballId !== targetExtraBall.id ||
        (extraAction.ticket && anticsBlocked) ||
        (extraAction.phase === 'pounce' && crossesInput(actor, targetExtraBall, inputZone)))) stopExtra();
    world.pursuit = outsideZone ? 0.85 : (ownPlay?.phase === 'seek' || joiningYarn || chasingExtra) ? desktopYarnPursuit(Math.max(yarnInterest.value, targetExtraBall ? 0.65 : 0)) :
      choice.intent === 'evade' ? 1 : undefined;
    const screenPlay = screenToy.advance(dt, actor, {
      allow: !avoidPlay && !stay && !chasingExtra && choice.intent !== 'beg' && !accompany && !reacting && !inputCovered && !activePlay && !joiningYarn && !yarnHeld && !actor.autoPlay && !napping && !typing && keyboardRate === 0 &&
        !encounter.active && grabId === null && actor.lift <= 0 && !actions.playing && actor.mode !== 'fly',
      allowScan:() => allow('circle'), automatic: activity === 'rest' && isDesktopIdle(actor) && raw.speed < 32,
      active: frame.visible && !frame.paused, time: world.simTime, scale: world.scale,
      duck: animal.species === '鸭', reach:animal.ballReach, screen: display
    });
    screenToyBusy = Boolean(screenPlay.active);
    const ballBusy = activePlay || joiningYarn || chasingExtra || screenToyBusy || reacting;
    const yieldingMouse = previouslyPassing || (occupancy>=45 && activity==='wander' && actor.speed>10*scale);
    const beingPetted = duckPetting.advance(dt, actor, raw, world.scale, animal.species === '鸭' &&
      !yieldingMouse && !inputCovered && !napping && !typing && !ballBusy && grabId === null && actor.lift <= 0 && !encounter.active &&
      !actor.autoPlay && ['idle','sit','walk','wag','flap','dance','march','spin'].includes(actor.clip)) ||
      frogPetting.advance(dt, actor, raw, world.scale, animal.species === '青蛙' &&
      !yieldingMouse && !inputCovered && !napping && !typing && !ballBusy && grabId === null && actor.lift <= 0 && !encounter.active &&
      !actor.autoPlay && ['idle','sit','walk','tilt','croak'].includes(actor.clip)) ||
      hamsterPetting.advance(dt, actor, raw, world.scale, animal.species === '仓鼠' &&
      !yieldingMouse && !inputCovered && !napping && !typing && !ballBusy && grabId === null && actor.lift <= 0 && !encounter.active &&
      !actor.autoPlay && ['idle','sit','walk','nibble','stuff','wash','squeak'].includes(actor.clip));
    if (beingPetted && !wasBeingPetted) {
      actions.reset();
      behavior.selectMode('sit');
      inspection = null;
    } else if (wasBeingPetted && !beingPetted && !napping && grabId === null && !activePlay && !screenToyBusy) {
      if (actor.mode === 'sit') behavior.selectMode('follow');
      routine.setDown();
      activity = 'rest';
      wanderTarget = null;
    }
    wasBeingPetted = beingPetted;
    const canType = () => (keyboardRate > 0 || (typing && resuming)) && atKeyboard &&
      grabId === null && actor.lift <= 0 && !napping && !ballBusy && !feeding && !seekingTreat &&
      (stay || accompany || activity === 'rest') && !actions.playing && !pendingDizzy && !encounter.active && !beingPetted;
    if (typing && !canType()) {
      typing = false;
      if (grabId === null) behavior.selectMode('follow');
    }
    const socialInterrupted = stay || frame.typing_active || resuming || outsideZone || seekingTreat || feeding || chasingExtra ||
      grabId !== null || actor.lift > 0 || yarnHeld || (playJob && !cautious) || joiningYarn || screenToyBusy ||
      inputCovered || accompany || reacting || actor.autoPlay || pendingDizzy || beingPetted || napping || canType();
    socialAvailable = !socialInterrupted && !typing && !actions.playing &&
      freeToReact && (actor.mode === 'follow' || actor.mode === 'sit') &&
      ['idle','sit','walk','jog','run'].includes(actor.clip);
    const socialChosen = choice.intent === 'social';
    const interaction = companionsAI.advance(choice.intent, actor, socialAvailable);
    const greetingPlan = social.advance(dt, actor, companions.socialPeers, {
      available: socialAvailable && socialChosen, interrupt: socialInterrupted || !socialChosen, ready: isDesktopIdle(actor),
      ...socialOptions, interest:world.petPersonality.ballDrive
    });
    encounter = hunt.advance(choice.intent === 'antic' && socialAvailable, actor, scale) ?? interaction ?? greetingPlan;
    if (interaction) world.pursuit = interaction.pursuit;
    if (interaction?.intent === 'retreat' && animal.species === '仓鼠' && (activity !== 'rest' || inspection)) {
      // The pre-scare destination can be on the other side of the pursuer.
      wanderTarget = null;
      inspection = null;
      routine.setDown();
      activity = 'rest';
    }
    if (encounter.greet) brain.feedback('greeted');
    const canTap = !accompany && !reacting && activity === 'mouse' && !inputCovered && !napping && !typing && !activePlay && !chasingExtra &&
      !joiningYarn && !screenToyBusy && !yarnHeld && !encounter.active && grabId === null &&
      actor.lift <= 0 && actor.mode !== 'fly' && !pendingDizzy;
    if (mouseTapUntil && (!canTap || world.simTime >= mouseTapUntil)) {
      mouseTapUntil = 0;
      if (!napping && grabId === null && actor.lift <= 0) behavior.selectMode('follow');
    }
    if (canTap && click && !mouseTapUntil && !inPetGrabArea(click.x, click.y, grabArea()) && allow('tap')) {
      const turn = wrapAngle(Math.atan2(click.x - actor.x, click.y - actor.y) - actor.yaw);
      facePoint(click, 0.12, 8);
      const clip = animal.species === '猫' ? (turn < 0 ? 'pawRight' : 'pawLeft') : animal.tap;
      if (behavior.playAction) behavior.playAction(clip);
      else behavior.selectMode(clip);
      mouseTapUntil = world.simTime + animal.clips[clip].duration;
    }
    world.directMove = Boolean(encounter.target);
    if (encounter.finished && !napping && grabId === null && actor.lift <= 0) behavior.selectMode('follow');
    const request = foodRequest.advance(dt, choice.intent === 'beg' && careFacts.canBeg && !activePlay &&
      !beingPetted && !encounter.active && !mouseTapUntil, world, behavior, animal, care);
    let roaming=false;
    if (grabId !== null) behavior.drag(x, y);
    else if (outsideZone) {
      if (actor.mode !== 'follow' || actor.autoPlay || actor.returning) behavior.selectMode('follow');
      actions.reset();
      inspection = null;
      wanderTarget = null;
      zoneEntryTarget ??= clampToPlayZone(actor.x, actor.y, playZone, 28 * scale);
      const goalDisplay = nearestDisplay(zoneEntryTarget.x, zoneEntryTarget.y);
      world.pointer = followTarget(display, goalDisplay, zoneEntryTarget);
      world.directMove = true;
    } else if (napping) {
      world.pointer = null;
      world.directMove = false;
      actor.turnRate = 0;
    } else if (inputCovered) {
      world.pointer = null;
    } else if (feeding) {
      inspection = null;
      wanderTarget = null;
      world.pointer = null;
      world.directMove = false;
      if (actor.mode !== 'eat') behavior.selectMode('eat');
      if (treat) facePoint(bowlTarget ?? treat, dt, 4.2);
      else faceUser(raw, dt, 2.8);
      if (eatingTreat && treat.fedSlot !== slot) care.eatFromBowl(Math.min(treat.remaining, dt / 3.4));
    } else if (atBowl) {
      world.pointer = null;
      world.directMove = false;
      facePoint(bowlTarget,dt,6.5);
      const angle = Math.atan2(treat.x-actor.x,bowlDepth);
      if (treatDist < 3*scale || Math.abs(wrapAngle(angle-actor.yaw)) < 0.16) {
        if (actor.mode !== 'gather') {
          routine.setDown();
          activity = 'rest';
          behavior.selectMode('gather');
        }
        gatheredBowl = treat;
      }
    } else if (seekingTreat) {
      inspection = null;
      wanderTarget = null;
      if (actor.mode !== 'follow' || actor.autoPlay || actor.returning) behavior.selectMode('follow');
      const treatDisplay = nearestDisplay(treat.x, treat.y);
      world.pointer = followTarget(display, treatDisplay, treat);
      world.directMove = true;
    } else if ((accompany || reacting) && !activePlay && !beingPetted) {
      if (!typing && (actor.mode !== 'follow' || actor.autoPlay || actor.returning)) behavior.selectMode('follow');
      inspection = null;
      const target = stay ? null : accompany ? companionTarget(actor, typingTarget, inputZone, typingDisplay.scale,
        (x, y) => workPoint(typingDisplay, x, y)) : choice.target;
      world.pointer = typing ? null : target && (accompany ? followTarget(display, typingDisplay, target) : target);
      world.directMove = Boolean(world.pointer);
      if (!world.pointer && !typing) facePoint(accompany ? typingTarget : activeBall, dt, 5.2);
    } else if (chasingExtra && !activePlay) {
      if (actor.mode !== 'follow' || actor.autoPlay || actor.returning) behavior.selectMode('follow');
      const dx = targetExtraBall.x - actor.x, dy = targetExtraBall.y - actor.y;
      const dist = Math.hypot(dx, dy);
      const reach = ((animal.ballReach ?? 46) + 10) * scale;
      const leap = aerialLeap(animal.species);
      const angle = Math.abs(wrapAngle(Math.atan2(dx, dy) - actor.yaw));
      if (!extraAction && leap && isRunning && world.simTime >= extraPounceReadyAt &&
          !crossesInput(actor, targetExtraBall, inputZone) && dist >= 68 * scale &&
          dist <= (animal.species === '鸭' ? 310 : 265) * scale && activeBallSpeed <= 450 &&
          angle < (animal.species === '鸭' ? 0.80 : 0.76)) {
        extraAction = {ballId: targetExtraBall.id, phase: 'pounce', elapsed: 0};
        extraPounceReadyAt = world.simTime + 3.0;
      }
      if (!extraAction && dist <= reach && world.simTime - extraStrikeAt > 0.7) {
        facePoint(targetExtraBall, dt, 8);
        if (angle < 0.65 || dist < 8 * scale) {
          extraAction = {ballId: targetExtraBall.id, phase: 'swat', elapsed: 0};
          extraStrikeAt = world.simTime;
        }
      }
      world.pointer = null;
      world.directMove = false;
      if (extraAction?.ticket) {
        extraAction.elapsed += dt;
        if (extraAction.elapsed >= antics[extraAction.antic_id].duration) {
          extraAction.ticket.complete();
          extraAction = null;
          extraStrikeAt = world.simTime;
        } else {
          driveStunt(extraAction,targetExtraBall,scale,extraAction.elapsed);
          steerExtra(targetExtraBall);
        }
      } else if (extraAction) {
        const airborne = extraAction.phase === 'pounce';
        const impact = airborne ? leap.impact : swatTime;
        extraAction.elapsed += dt;
        if (!extraAction.contact && extraAction.elapsed >= impact) {
          extraAction.contact = {x: targetExtraBall.x, y: targetExtraBall.y};
          const hit = dist <= (airborne ? leap.reach * scale : reach + 8 * scale) && (angle < 1.25 || dist < 8 * scale);
          const event = !anticsBlocked && ballAccident(animal, airborne, !hit);
          const stunt = event && startStunt(event, {pet_id:profileId, species:animal.species,
            x:actor.x, y:actor.y, yaw:actor.yaw, scale}, targetExtraBall, world.bounds, journal);
          if (stunt) {
            Object.assign(extraAction,stunt.fields,{ticket:stunt.ticket});
            steerExtra(targetExtraBall);
          } else if (hit) {
            const dir = dist > 1 ? {x: dx / dist, y: dy / dist} : {x: Math.sin(actor.yaw), y: Math.cos(actor.yaw)};
            const spec = getBallSpec(targetExtraBall.ballType);
            const playful = world.petPersonality.playful ?? 0.5;
            const strength = airborne ? (280 + 135 * playful) * leap.strength : 260 + 130 * playful;
            const power = strength * (spec.speedMul ?? 1) * scale;
            pendingExtraHit = {id: targetExtraBall.id, vx: dir.x * power, vy: dir.y * power, striker: slot};
            brain.feedback('contact');
          }
        }
        if (extraAction.elapsed >= (airborne ? leap.duration : swatTime + strikeTime)) extraAction = null;
      } else if (dist > reach) {
        const goalDisplay = nearestDisplay(targetExtraBall.x, targetExtraBall.y);
        world.pointer = followTarget(display, goalDisplay, targetExtraBall);
        world.directMove = Boolean(world.pointer);
      }
    } else if (activePlay) {
      if (actor.mode !== 'follow' || actor.autoPlay || actor.returning) behavior.selectMode('follow');
      const cursor = workPoint(cursorDisplay, x, y);
      const guide = yarnPlayGuide(ownPlay, slot, actor, toy, cursor, world.scale, animal.ballReach);
      const goal = ownPlay?.phase === 'carry' ? cursorDisplay : yarnDisplay;
      world.pointer = guide.target && (display === goal ? workPoint(display, guide.target.x, guide.target.y) : followTarget(display, goal, guide.target));
      world.directMove = Boolean(world.pointer);
      if (!pouncing && !world.pointer && guide.face && actor.speed < 10 * world.scale) facePoint(guide.face, dt, 5.2);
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
      if ((encounter.target || encounter.catMouse) && actor.mode !== 'follow') behavior.selectMode('follow');
      world.pointer = encounter.target ? workPoint(display, encounter.target.x, encounter.target.y) : null;
      if (!encounter.target && encounter.face && actor.speed < 4 * world.scale) {
        const bearing = Math.atan2(encounter.face.x - actor.x, encounter.face.y - actor.y);
        actor.yaw = wrapAngle(actor.yaw + clamp(wrapAngle(bearing - actor.yaw), -dt * 4.5, dt * 4.5));
      }
      if (encounter.greet && allow('greet')) {
        const greeting = animal.call;
        if (behavior.playAction) behavior.playAction(greeting);
        else behavior.selectMode(greeting);
        gate.emit('social',world.simTime,parameters());
      }
    } else if (request) {
      inspection = null;
      world.pointer = request.target && followTarget(display, cursorDisplay, request.target);
      world.directMove = Boolean(world.pointer);
    } else if (beingPetted) {
      world.pointer = null;
      faceUser(raw, dt, 3.5);
    } else if (mouseTapUntil || actor.clip === 'pet' && !actions.playing) {
      world.pointer = null;
    } else if (!typing && !canType() && actor.lift <= 0) {
      chooseActivity(dt, display, cursorDisplay);
      roaming=true;
    }
    if (playJob && !activePlay && actor.autoPlay) {
      actor.autoPlay = false;
      actor.returning = false;
      world.pointer = null;
    }
    if (!stay && inputZone && !napping && grabId === null && actor.lift <= 0 && actor.mode !== 'fly') {
      const target = routeAroundInput(actor, world.pointer, inputZone, (x, y) => workPoint(display, x, y), 18 * scale);
      if (target !== world.pointer) {
        world.pointer = target;
        world.directMove = Boolean(target);
        if (target && actor.mode !== 'follow') behavior.selectMode('follow');
      }
    }
    if (!stay && world.pointer && !napping && !(groundSeed && treatDist < 105*scale) && grabId === null && actor.lift <= 0 &&
        actor.mode !== 'fly' && !pouncing && !extraAction && !encounter.active) {
      world.pointer = steerAroundPeers(actor, slot, world.pointer, frame.peers, scale, world.bounds);
      if (cautious && !accompany && !seekingTreat && !outsideZone && !reacting && !inputZone) {
        world.pointer = companionsAI.safeRoute(world.pointer);
      }
    }
    if (playZone && inPlayZone && world.pointer) {
      world.pointer = clampToPlayZone(world.pointer.x, world.pointer.y, playZone, 14 * scale);
    }
    if (typing) facePoint(typingTarget, dt, 1.65);
    // Keep the ordinary gait/acceleration solver. Only its travel speed changes.
    const crossing = roaming && world.pointer && !actor.autoPlay && actor.mode==='follow'
      && !stay && !typing && !resuming && !actions.playing && !playJob;
    const urgency = crossing ? crossingWeight(occupancy) : 0;
    world.speedFactor=0.56+0.72*urgency;
    passThrough=urgency>0.25;
    const mouseSpeed = raw.speed;
    const suppressPetting = passThrough || napping || activePlay || Boolean(extraAction) || screenToyBusy || typing || canType() || Boolean(request);
    world.suppressBallDodge = true;
    if ((pouncing || extraAction?.phase === 'pounce') && animal.species === '青蛙') behavior.resetFeet();
    if (suppressPetting) raw.speed = 0;
    behavior.update(dt);
    if (encounter.move) {
      const p = workPoint(display, encounter.move.x, encounter.move.y);
      Object.assign(actor, world.bounds(p.x,p.y), {yaw:encounter.yaw, turnRate:0, speed:0});
    }
    if (pouncing) moveDesktopYarnAerial(animal, ownPlay, actor, toy, scale, dt, world.bounds);
    else if (extraAction?.phase === 'pounce') moveDesktopYarnAerial(animal, extraAction, actor, targetExtraBall, scale, dt, world.bounds);
    moveStunt(ownPlay ?? extraAction, actor, extraAction ? targetExtraBall : toy, scale, world.bounds);
    if (napping || actor.clip === 'sleep') {
      actor.yaw = yawBefore;
      actor.turnRate = 0;
    }
    if (suppressPetting) raw.speed = mouseSpeed;
    if (!inputCovered && (actor.clip === 'pet' || napUpdate.wake)) faceUser(raw, dt, 2.4);
    if (previousClip !== 'wake' && actor.clip === 'wake') wakeRecoveryPending = true;
    const stoodUp = previousClip === 'sit' && ['idle','walk','jog','run'].includes(actor.clip);
    const wokeUp = napUpdate.wake || (previousClip !== 'wake' && actor.clip === 'wake');
    if ((stoodUp || wokeUp) && grabId === null && allow('quickWag')) {
      quickWagAt = world.simTime + (wokeUp && animal.species === '猫' ? 0.76 : 0);
    }
    idleFacing.advance(dt, actor, !inputCovered && !mouseTapUntil && !napping && !typing &&
      !canType() && !encounter.active && !inspection && !activePlay && !extraAction && !joiningYarn && !screenToyBusy &&
      !request && !beingPetted && activity === 'rest' && !actions.playing && isDesktopIdle(actor));
    if (!stay && grabId === null && actor.lift <= 0 && !(hamster && (feeding || groundSeed && treatDist < 105*scale))) {
      const neighbors = encounter.catMouse && !encounter.cautious ? frame.peers.filter(p => p.pet_id !== encounter.id) : frame.peers;
      const spacing = petSpacing(actor, slot, neighbors, world.scale, dt);
      if (spacing.x || spacing.y) Object.assign(actor, world.bounds(actor.x + spacing.x, actor.y + spacing.y));
    }
    care.advance(dt, {
      resting: napping || actor.clip === 'sleep',
      playing: Boolean(activePlay || joiningYarn || chasingExtra || screenToyBusy),
      active: actor.speed > 15 * world.scale
    });
    if (actor.clip === 'pet' || beingPetted) {
      care.pet(dt, {accompanying: accompany});
    }
    sessionSaveTimer += dt;
    if (sessionSaveTimer >= 5) {
      sessionSaveTimer = 0;
      saveSessionState();
    }
    if (grabId !== null) {
      const turned = wrapAngle(actor.yaw - yawBefore);
      grabSpin = grabSpin * Math.exp(-dt * 0.3) + turned;
    }
    if (onEntry('purr',animal.species==='猫' && actor.clip === 'pet' && raw.speed < 15 &&
        actor.petCharge > 0.9 && !actions.playing && activity === 'rest')) {
      actions.react(animal, 'purr360');
      behavior.playAction?.('purr360');
    }
    const idle = activity === 'rest' && !actions.playing && isDesktopIdle(actor);
    const ready = idle || ((stay || accompany) && !world.pointer && isDesktopIdle(actor));
    if (onEntry('type',!typing && ready && canType())) {
      if (typingPose.weight === 0) typingBeat = 0;
      behavior.selectMode('sit');
      world.pointer = null;
      typingDuration = 0;
      typingSide = typingTailSide(actor.yaw);
      typing = true;
    }
    const overload = typingLoad.advance(dt,typing,keyboardRate,world.petPersonality.endurance,
      {pet_id:profileId,species:animal.species});
    if (typing) {
      typingDuration += dt;
      if (keyboardRate > 0 && (overload == null || overload < 0.72 || overload > 2.25)) typingBeat += dt * keyboardRate * smoothstep(0, 0.18, typingDuration);
      else typingBeat = mix(typingBeat, Math.ceil(typingBeat), follow(16, dt));
    }
    const canObserve = idle && !accompany && !reacting && !typing && !encounter.active && !screenToyBusy && !beingPetted &&
      !activePlay && !joiningYarn;
    const gaze = observation.advance(dt, actor, canObserve ? {
      allowLook:() => allow('look'), cursor: raw, peers: companionsAI.visiblePeers(), yarn: primary || sharedYarn ? {x: toy.x, y: toy.y, speed} : null,
      window: foregroundBounds, display, scale
    } : undefined);
    pose = behavior.evaluate(dt);
    pose = gazePose.apply(animal, pose, dt, canObserve ? 'gaze' : null, base => {
      const headTurn = gaze.yaw * gaze.weight;
      base.head.yaw += Math.abs(actor.yaw) < 1.31 ? clamp(headTurn, -1.31 - actor.yaw, 1.31 - actor.yaw) :
        -Math.sign(actor.yaw) * 0.42 * gaze.weight;
      base.head.pitch += gaze.pitch * gaze.weight;
      if (animal.species === '猫') base.eyes.lookX += gaze.yaw * gaze.weight * 0.4;
      return base;
    });
    if (!encounter.cautious) applyAttention(pose, actor, animal.species, encounter);
    const wagTime = world.simTime - quickWagAt;
    const wagging = !napping && !activePlay && !typing && grabId === null && wagTime >= 0 && wagTime < 0.78;
    pose = wagPose.apply(animal, pose, dt, wagging ? quickWagAt : null, base => {
      wagDesktopTail(animal, base, wagTime, smoothstep(0, 0.10, wagTime) *
        (1 - smoothstep(0.53, 0.78, wagTime)), 4.6);
      return base;
    });
    pose = typingPose.apply(animal, pose, dt, typing ? 'typing' : null,
      () => desktopTypingPose(animal, actor.yaw, typingBeat, world.simTime, typingSide));
    pose = tiredTyping(animal,pose,overload);
    const yarnAction = ownPlay?.phase !== 'pounce' || pouncing ? ownPlay : null;
    const extraStrike = extraAction?.phase === 'swat' && extraAction.contact ? extraAction.elapsed - swatTime : null;
    const contact = extraAction ? extraAction.contact ?? targetExtraBall : playJob?.contact ?? toy;
    pose = yarnPose(animal, pose, dt, actor, scale, yarnAction ?? extraAction, strike ?? extraStrike, contact, desktopYarnPose);
    pose = screenYarnPose(animal, pose, dt, actor, scale, screenPlay.job, screenPlay.strike, screenPlay.contact ?? screenPlay.face);
    if (animal.species === '鸭') duckPetting.apply(pose, world.simTime);
    else if (animal.species === '青蛙') frogPetting.apply(pose, world.simTime);
    else if (animal.species === '仓鼠') hamsterPetting.apply(pose, world.simTime);
    const cat = animal.species === '猫';
    const vocal = cat ? actor.meowTime >= 0 || actor.clip === 'meow' :
      actor.quackTime >= 0 || actor.clip === animal.call || (pose.fx?.quack ?? 0) > 0.18 || (pose.fx?.croak ?? 0) > 0.18 || (pose.fx?.squeak ?? 0) > 0.18;
    const purring = cat && (actor.clip === 'pet' || actor.clip === 'purr360');
    if (vocal && !wasVocal) playVoice();
    if (purring && !wasPurring) sfx.playPurr(0.48);
    wasVocal = vocal;
    wasPurring = purring;
    const listening = sustained('music',frame.music_playing && grabId === null && actor.lift <= 0 &&
      !typing && !napping && !ballBusy && !playJob && !encounter.active && !beingPetted && ['idle','sit','walk'].includes(actor.clip));
    pose = musicPose.apply(animal, pose, dt, listening ? 'music' : null, base => {
      swayToDesktopMusic(base, world.simTime + slot * 0.22, 1);
      return base;
    });
    if (encounter.catMouse) pose = chasePose(animal, pose, encounter);
    companionsAI.applySweat(pose, socialAvailable && !request);
    pose = stuntPose(animal, pose, ownPlay ?? extraAction, actor, extraAction ? targetExtraBall : toy, scale, 15.5 / drawScale);
    hunt.apply(pose, actor, scale);
    pose = gate.player.apply(animal,pose,world.simTime,grabId !== null || encounter.hidden);
    if (!anticsBlocked) startled(pose, animal.species, profileId, frame.peers);
    updateSingedPose();
  }

  function yarnMotion() {
    const removed = ballSpec.visible === false;
    return {
      x: Math.round(toy.x), y: Math.round(toy.y), spin: toy.spin, vx: toy.vx, vy: toy.vy,
      colorIdx: ballSpec.colorIdx ?? 0,
      held: world.dragId !== null, hidden: removed || yarnIsCarried(), removed,
      play: removed ? null : playJob, cue: removed ? null : yarnCue.read(world.simTime)
    };
  }

  function yarnIsCarried() {
    return ballSpec.visible === false || yarnCarryWeight(playJob) !== null;
  }

  function yarnHitArea() {
    const radius = 18 * nearestDisplay(toy.x, toy.y).scale;
    return {x: toy.x, y: toy.y, rx: radius, ry: radius};
  }

  function grabArea() {
    if (performanceRole?.holding) return {...contextArea(),rx:47*world.scale,ry:42*world.scale};
    return petGrabArea(actor, world.scale, animal.species);
  }

  function contextArea() {
    const s = world.scale * animal.bodyScale;
    return {
      x: actor.x,
      y: actor.y - (33 + (actor.lift || 0) * 0.927) * s,
      rx: 48 * s,
      ry: 42 * s
    };
  }

  function pointerDrag(x, y, time) {
    if (grabId !== null) petThrow.sample(x, y, time);
  }

  function releaseGrab(x, y, time) {
    if (grabId === null) return;
    let fling = null;
    if (Number.isFinite(time)) {
      pointerDrag(x, y, time);
      fling = petThrow.release(time, nearestDisplay(x, y).scale);
      if (fling) behavior.drag(x, y);
    }
    petThrow.reset();
    const id = grabId;
    grabId = null;
    pendingDizzy = !fling && animal.species === '猫' && Math.abs(grabSpin) >= TAU * 1.25;
    behavior.drop(fling);
    if (fling) {
      stopExtra();
      encounter = {};
      performanceRole = performanceEvent = null;
      typing = false;
    }
    routine.setDown();
    activity = 'rest';
    actions.reset();
    wanderTarget = null;
    world.pointer = null;
    host.releaseCapture(id);
  }

  function pointerDown(x, y, id, time = performance.now()) {
    if (passThrough || encounter.hidden || performanceRole?.hidden || grabId !== null || !frame?.visible || frame.paused || coversInput(actor, inputZone)) return false;
    if (!inPetGrabArea(x, y, grabArea())) return false;
    if (performanceRole?.holding) {
      requestSpit = true;
      return 'spit';
    }
    grabId = id;
    petThrow.reset();
    petThrow.sample(x, y, time);
    grabSpin = 0;
    actions.reset();
    napping = false;
    nap.reset();
    world.pointer = null;
    behavior.grab(x, y);
    return true;
  }

  function contextAt(x, y) {
    return !passThrough && !encounter.hidden && !performanceRole?.hidden && grabId === null && Boolean(frame?.visible) && !coversInput(actor, inputZone) &&
      inPetGrabArea(x, y, contextArea());
  }

  function update(next, dt, frozen) {
    frame = next;
    menuOpen = frozen;
    active = frame.visible && !frame.paused;
    if (active && !frozen) advance(dt);
    else {
      lastClickSerial = frame.mouse_click?.serial;
      if (!active) screenToy.clear();
    }
    if (!active) {passThrough=false; releaseGrab();}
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

  function petPoint(includeTail = true) {
    if (!active) return null;
    return {
      pet_id:profileId, species:animal.species, speed:actor.speed, clip:encounter.roll ? encounter.phase : gate.player.clip ?? actor.clip,
      interactions:gate.packets(world.simTime),
      greeting_fire:greetingFire(animal,actor,pose,world.scale,gate.player.burst,'fire',gate.player.contact),
      hidden:Boolean(encounter.hidden), rolling:Boolean(encounter.roll), swat:encounter.swat ?? null,
      fleeing_from:encounter.catMouse && !encounter.cautious && encounter.intent === 'retreat' ? encounter.id : null,
      antics_blocked:encounter.catMouse || anticsBlocked || menuOpen || screenToyBusy || actions.playing || Boolean(feedingUntil) || typing,
      request_spit:requestSpit,
      furniture_blocked:menuOpen,
      group_event:primary ? groupEvent : null, bed_event:primary ? bedEvent : null,
      pouch_event:primary ? pouchEvent : null, performing:performanceEvent?.id ?? null,
      goal_ball:extraAction ? String(extraAction.ballId) : wantsYarn || playJob?.slot === slot ? 'primary' :
        lockedBallId != null && ['chase','intercept'].includes(brain.state.intent) ? String(lockedBallId) : null,
      windup:encounter.phase === 'stalk' ? 'stalk' : extraAction?.phase ?? (playJob?.slot === slot ? playJob.phase : null),
      ...hunt?.signal(),
      ...(includeTail && pose && animal.species === '猫' && frame.peers.some(p => p.species === '青蛙') ?
        tailTip(animal, actor, pose, world.scale) : {}),
      pursuing:!menuOpen && encounter.intent === 'pursue' ? encounter.id : null,
      following:['trail','settle'].includes(encounter.intent) ? encounter.id : null,
      protected:encounter.intent === 'retreat' || Boolean(companionsAI?.protected), vocal:actor.clip === 'croak',
      x: actor.x, y: actor.y, scale: world.scale, moving: actor.speed > 13 * world.scale,
      airborne: actor.lift > 0 || grabId !== null || actor.clip === 'fly',
      available: socialAvailable && !typing && !menuOpen && !encounter.hidden, greeting_to: encounter.greetingTo ?? null,
      approaching: encounter.approaching ?? null, play_available: playAvailable && !encounter.catMouse, yaw: actor.yaw, curiosity,
      ball_reach:animal.ballReach, is_duck: animal.species === '鸭', running: runningFast,
      aerial_clear: Boolean(animal.intercept) && !crossesInput(actor, toy, inputZone), intercept: brain.state.intent === 'intercept',
      ball_drive: world.petPersonality.ballDrive, agility: world.petPersonality.agility, ball_interest: yarnInterest.value, want_yarn: wantsYarn, keeps_yarn: keepsYarn
    };
  }

  function areas() {
    const clear = !passThrough && !encounter.hidden && !performanceRole?.hidden && !coversInput(actor, inputZone);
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
    // The jet can point up or down as well as sideways.
    const reach = pose?.fx?.jet || performanceRole?.jet ? 220*drawScale : 0;
    const pad = Math.max(180,reach), top = Math.max(207,reach+48*drawScale,performanceRole?.bike?144*drawScale:performanceRole?.visit==='bounceMat'?180*drawScale:0);
    return {x: (actor.x - ox) / dpr - pad*k, y: (actor.y - oy) / dpr - top*k,
      w: 2*pad*k, h: (top+Math.max(height-207,reach))*k, k};
  }

  function renderInterval() {
    const cursor = world.rawCursor;
    const quiet = Math.hypot(cursor.x - actor.x, cursor.y - actor.y) > 120 * world.scale &&
      cursor.speed < 32 && !frame.typing_active;
    return napping && actor.clip === 'sleep' && quiet ? 1000 / 15 : 0;
  }

  function canRender() {
    return Boolean(!encounter.hidden && !performanceRole?.hidden && pose && frame?.visible);
  }

  function render(ctx, ox, oy, dpr) {
    if (encounter.hidden || performanceRole?.hidden) return;
    const area = region(ox, oy, dpr);
    const {k} = area;
    const ds = drawScale * k;
    const x = (actor.x - ox) / dpr, y = (actor.y - oy) / dpr;
    ctx.save();
    try {
      ctx.beginPath();
      ctx.rect(area.x, area.y, area.w, area.h);
      ctx.clip();
      if (typingPose.weight > 0) {
        drawDesktopKeyboard(ctx, x, y, actor.yaw, ds, typingBeat, animal.species, typingPose.weight,pose.fx.keyboardSlide);
      }
      const mouth = playJob?.slot === slot && yarnIsCarried() ? yarnInMouth(animal, pose) : null;
      const drawPet = () => animal.draw(ctx, x, y, ds, pose, false, decoration, gpuSamples, roster.outlinePercent / 100);
      if (mouth) {
        const lifted = yarnCarryWeight(playJob);
        const bodyScale = ds * animal.bodyScale;
        const drawBall = () => drawDesktopBall(ctx,
          x + mix((toy.x - actor.x) / dpr, mouth.x * bodyScale, lifted),
          y + mix((toy.y - actor.y) / dpr, mouth.y * bodyScale, lifted),
          mix(0.72 * k, carriedBallScale * ds, lifted), toy.spin, ballSpec);
        const behindPet = mouth.behind || lifted < 0.72;
        if (behindPet) drawBall();
        drawPet();
        if (!behindPet) drawBall();
      } else {
        drawPet();
      }
      if (musicPose.weight > 0.02) {
        drawDesktopMusicNotes(ctx, x, y, ds, world.simTime + slot * 0.22, musicPose.weight);
      }
      if (performanceRole) drawEventFx(ctx,performanceEvent,performanceRole,x,y,ds);
      if (actor.clip === 'beg') {
        const display = nearestDisplay(actor.x, actor.y);
        drawFoodBubble(ctx, x, y, ds, actor, animal, (actor.y - display.top) / dpr,
          (actor.x - display.left) / dpr, (display.right - actor.x) / dpr);
      }
    } finally {
      ctx.restore();
    }
  }

  function saveSessionState() {
    if (!profileId || !Number.isFinite(actor.x) || !Number.isFinite(actor.y)) return null;
    care.save();
    const mode = napping || actor.clip === 'sleep' ? 'sleep'
      : (actor.mode === 'sit' ? 'sit' : 'follow');
    return writePetSessionState(profileId, {
      x: actor.x,
      y: actor.y,
      yaw: actor.yaw,
      activity,
      mode,
      napping: Boolean(napping || actor.clip === 'sleep'),
      ...(primary ? {ballX: toy.x, ballY: toy.y} : {})
    });
  }

  function init(first, placement) {
    frame = first;
    active = frame.visible && !frame.paused;
    loadSlot();
    const {cursor_x: x, cursor_y: y} = frame;
    const saved = readPetSessionState(profileId || 'main');
    const display = saved ? nearestDisplay(saved.x, saved.y) : nearestDisplay(x, y);
    const width = display.workRight - display.workLeft;
    const height = display.workBottom - display.workTop;
    if (saved) {
      let pos = workPoint(display, saved.x, saved.y);
      if (playZone && !pointInPolygon(pos.x, pos.y, playZone)) {
        pos = clampToPlayZone(pos.x, pos.y, playZone, 14 * display.scale);
      }
      Object.assign(actor, pos);
      activity = saved.activity || 'rest';
      if (saved.napping || saved.mode === 'sleep') {
        napping = true;
        behavior.selectMode('sleep');
      } else if (saved.mode === 'sit') {
        behavior.selectMode(saved.mode);
      }
    } else {
      Object.assign(actor, workPoint(display, display.workLeft + (0.61 - slot * 0.07) * width, display.workTop + (0.67 - slot * 0.025) * height));
    }
    inPlayZone = Boolean(playZone && pointInPolygon(actor.x, actor.y, playZone));
    zoneEntryTarget = null;
    if (primary && saved && Number.isFinite(saved.ballX) && Number.isFinite(saved.ballY)) {
      const ballDisplay = nearestDisplay(saved.ballX, saved.ballY);
      Object.assign(toy, workPoint(ballDisplay, saved.ballX, saved.ballY));
    } else {
      Object.assign(toy, workPoint(display, actor.x + 146 * display.scale, actor.y + 34 * display.scale));
    }
    if (playZone && !pointInPolygon(toy.x, toy.y, playZone)) Object.assign(toy, playZoneCenter(playZone));
    actor.yaw = saved?.yaw ?? Math.atan2(toy.x - actor.x, toy.y - actor.y);
    if (placement) {
      Object.assign(actor, workPoint(display, placement.x, placement.y), {yaw:placement.yaw});
      if (placement.goal) {
        routine.startWalk();
        activity = 'wander';
        wanderTarget = workPoint(display, placement.goal.x, placement.goal.y);
      }
      if (primary) Object.assign(toy,workPoint(display, placement.ball.x, placement.ball.y));
    }
    Object.assign(world.rawCursor, {x, y});
    pose = behavior.evaluate(0);
  }

  function setBallSpec(next) {
    ballSpec = next ?? readDesktopBall();
  }

  function setPlayZone(next) {
    if(ensemble?.current?.station?.ride) ensemble.cancel();
    wanderPath=null;
    playZone = next ?? null;
    inPlayZone = Boolean(playZone && grabId === null && actor.lift <= 0 && pointInPolygon(actor.x, actor.y, playZone));
    zoneEntryTarget = null;
    if (playZone) {
      wanderTarget = null;
      inspection = null;
      if (primary && !pointInPolygon(toy.x, toy.y, playZone)) {
        Object.assign(toy, playZoneCenter(playZone), {vx: 0, vy: 0});
      }
      if (!inPlayZone) {
        napping = false;
        nap.reset();
        actions.reset();
        if (grabId === null) behavior.selectMode('follow');
      }
    }
  }

  function onStorage(event) {
    const id = roster.enabled[slot];
    if (!frame?.ready) return;
    if (event.key === ballTypeKey) {
      ballSpec = readDesktopBall();
      return;
    }
    if (event.key === playZoneKey) {
      setPlayZone(readPlayZone());
      return;
    }
    if (event.key === behaviorKey) {
      applyBehaviorMode(readPetBehavior());
      return;
    }
    if (event.key !== rosterKey && event.key !== profileKey(id)) return;
    loadSlot();
  }

  function feed(amount = 0.42) {
    if (grabId !== null || actor.lift > 0) return false;
    napping = false;
    nap.reset();
    actions.reset();
    yarnPlay.finish(0);
    playJob = null;
    stopExtra();
    typing = false;
    inspection = null;
    wanderTarget = null;
    world.pointer = null;
    world.directMove = false;
    routine.setDown();
    activity = 'rest';
    gatheredBowl = null;
    feedingUntil = world.simTime + (animal.species === '仓鼠' ? 3.45 : 3.2);
    behavior.selectMode('eat');
    care.feed(amount);
    brain.feedback('fed');
    playVoice();
    return true;
  }

  function spawnBall(spec, fromPoint = null) {
    ballSpec = {...ballSpec, ...spec, visible: true};
    if (primary && fromPoint) {
      ensemble.releaseBall('primary');
      yarnPlay.finish(0);
      playJob = null;
      const targetDisplay = nearestDisplay(fromPoint.x, fromPoint.y);
      const area = desktopYarnBounds(targetDisplay);
      const dirX = fromPoint.x > (targetDisplay.workLeft + targetDisplay.workRight) * 0.5 ? -1 : 1;
      const start = {
        x: clamp(fromPoint.x + dirX * 36 * targetDisplay.scale, area.leftX + area.ballMargin, area.leftX + area.width - area.ballMargin),
        y: clamp(fromPoint.y - 6 * targetDisplay.scale, area.topY, area.bottomY)
      };
      const landed = playZone ? clampToPlayZone(start.x, start.y, playZone, 18 * targetDisplay.scale) : start;
      Object.assign(toy, {
        x: landed.x, y: landed.y,
        vx: dirX * (210 + Math.random() * 80) * targetDisplay.scale,
        vy: (-45 - Math.random() * 55) * targetDisplay.scale,
        spin: 0
      });
      yarnThrown = true;
      yarnCue.emit(world.simTime, Math.hypot(toy.vx, toy.vy) / targetDisplay.scale);
    }
  }

  function removeBall() {
    ensemble?.releaseBall('primary');
    ballSpec = {...ballSpec, visible: false};
    if (primary) {
      playJob = null;
      yarnPlay.finish?.(0);
      world.dragId = null;
      yarnOffset = null;
      toy.vx = 0;
      toy.vy = 0;
      yarnThrown = false;
    }
  }

  function consumeExtraBallHit() {
    const hit = pendingExtraHit;
    pendingExtraHit = null;
    return hit;
  }

  return {
    takeTrigger:id => gate.take(id,world.simTime), triggerState:() => ({...gate.inspect(),idle:actions.inspect(),routine:routine.inspect()}),
    slot, primary, parameters, screenToy, init, update, canRender, render, renderInterval, region, areas, petPoint, wantsForeground, receiveForeground,
    pointerDown, pointerDrag, contextAt, releaseGrab, onStorage, playVoice, yarnMotion, yarnIsCarried, yarnHitArea, handleYarnEvent,
    getBehaviorMode, setBehaviorMode, setBallSpec, setPlayZone, feed, spawnBall, removeBall, saveSessionState, consumeExtraBallHit,
    get ecology() { return companionsAI?.snapshot(); },
    get anticsHistory() { return journal.snapshot(); },
    get decision() { return brain.state; }, get typing() { return typing; }, get care() { return care; },
    get eatingTreat() { return eatingTreat || feedingUntil > world.simTime; },
    get eatingFromBowl() { return eatingTreat || (feedingUntil > world.simTime && frame.treat?.fedSlot === slot); },
    noteStrike(id,petId,ball) { ensemble?.struck(id,petId,ball); },
    get petId() { return profileId; },
    get groupEvent() { return groupEvent; },
    get bedEvent() { return bedEvent; },
    get renderDepth() { return actor.y + (performanceRole?.depth ?? 0)*100*world.scale; },
    get stuntBallId() { return extraAction?.ticket ? extraAction.ballId : null; },
    get lockedBallId() { return lockedBallId; },
    get aerialPouncing() { return Boolean(animal.intercept && (extraAction?.phase === 'pounce' || (playJob?.slot === slot && playJob?.phase === 'pounce'))); },
    nearestDisplay, get grabId() { return grabId; }, get actor() { return actor; }
  };
}

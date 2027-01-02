import {playsBall} from '../animals/ball-play.js';
import {isThrowing} from '../animals/roll.js';
import {createForaging, foragePose} from '../behavior/forage.js';
import {activityRate} from '../ecology/rhythm.js';
import {createCompanionship, applyAttention} from '../behavior/companionship.js';
import {graphFor,readParameters,passiveSignals} from '../behavior/graph.js';
import {createBrain} from '../behavior/brain.js';
import {applySinged,createGreetingScorch,greetingFire} from '../behavior/antics/surprises.js';
import {createFoodRequest} from '../behavior/food-request.js';
import {createYarnCue, createYarnInterest} from '../behavior/interest.js';
import {createJournal} from '../behavior/antics/journal.js';
import {createHunt, startled, tailTip} from '../behavior/antics/hunt.js';
import {moveStunt, stuntPose} from '../behavior/antics/ball.js';
import {createBallPlay, moveAerial, ballPlayPose, pursuitSpeed} from '../behavior/play.js';
import {animals} from '../animals/catalog.js';
import { createBall, updateBall, dragBall, throwBall } from '../toys/ball.js';
import { clamp, wrapAngle } from '../engine/math.js';
import {createPetThrow} from '../engine/pet-throw.js';
import {inPetGrabArea, petGrabArea, userFacingYaw} from './pet-grab.js';
import {createDuckPetting} from './duck-petting.js';
import {createFrogPetting} from './frog-petting.js';
import {createHamsterPetting} from './hamster-petting.js';
import {chooseInterestPoint} from './curiosity.js';
import {createPetNap, yarnTouchesPet} from './nap.js';
import {createPetSocial, petSpacing} from './social.js';
import {createYarnPlay, createYarnPoseLayer, yarnNoticeRadius, yarnCarryWeight, yarnPlayGuide, yarnPlayPose} from '../toys/yarn-play.js';
const {min, max, hypot} = Math;
const greetingCuriosity = traits =>
  traits.curiosity ?? clamp((traits.playful ?? 0.55) * 0.7 + (1 - (traits.lazy ?? 0.5)) * 0.3);

// The world is owned by one playground. Resizing and drawing never advance a clock.
export function createPlayground({random = Math.random, autonomous = false, allowIdleSleep = true, memory, care, observerId = 'lab-self', anticRandom = random, resolveGraph=graphFor, onMotion} = {}) {
  const world = {
    width: 0, height: 0, scale: 1, topY: 0, bottomY: 0, speedFactor: 1, simTime: 0,
    rawCursor: {x: 0, y: 0, speed: 0}, pointer: null, ripple: null, dragId: null, grabId: null,
    toy: createBall(), bounds, allowIdleSleep, managedBallInterest: autonomous, allowIdleBallPlay: !autonomous
  };
  let animal = animals[0];
  let behavior = animal.createBehavior(animal, world, random);
  let actor = behavior.actor;
  const {toy, rawCursor} = world;
  let lastPointTime = 0;
  let pose = behavior.evaluate(0);
  const checkGreetingScorch = createGreetingScorch(random);
  let singed = null;

  function updateSingedPose(companions) {
    if (!encounter.hidden) {
      singed = checkGreetingScorch(companions,animal,actor,pose,world.scale,world.simTime) ?? singed;
    }
    if (!singed) return;
    const age=world.simTime-singed.since;
    if (age>=singed.duration) singed=null;
    else applySinged(pose,animal.species,age,singed.heat,singed.duration);
  }
  const nap = createPetNap(random);
  const petThrow = createPetThrow();
  const duckPetting = createDuckPetting();
  const frogPetting = createFrogPetting();
  const hamsterPetting = createHamsterPetting();
  const yarnPose = createYarnPoseLayer();
  let gate = resolveGraph(animal.species).createGate(random,0,onMotion);
  let passive = {};
  function parameters() {
    return {...passive,...readParameters({actor,care:careStore,traits:world.petPersonality ?? animal.personality,
      species:animal.species,scale:world.scale}),candidates:brain.candidates};
  }
  world.hasMotionGraph = entry => entry === animal;
  const journal = createJournal({random:anticRandom, takeTrigger:(_,id) => gate.take(id,world.simTime), graphForPet:resolveGraph, now:() => Math.round(world.simTime*1000),
    parameters:pet => pet.pet_id !== observerId ? pet : parameters()});
  const hunt = createHunt(observerId, journal);
  let ballPlay = autonomous ? createBallPlay(random, journal) : createYarnPlay(random);
  const careStore = care ?? (memory && Number.isFinite(memory.hunger) ? memory : null);
  const foodRequest = createFoodRequest();
  let brain = createBrain(memory ?? careStore,resolveGraph(animal.species),random,gate), interest = createYarnInterest(random);
  let feedingUntil = 0;
  const cue = createYarnCue();
  function noticeBall() {
    if (playsBall(animal.species)) cue.emit(world.simTime, hypot(toy.vx, toy.vy) / world.scale);
  }
  let napping = false, localPlay, play, request, played = false;
  let ballPrevious;
  let investigation, lastLandmark, nextInvestigation = 7;
  let lastUserMove = -10;
  let wasBeingPetted = false;
  let companionsAI = createCompanionship(observerId);
  let forage = createForaging(observerId);
  let socialSlot = 0, social = createPetSocial(socialSlot, random), encounter = {};

  function bounds(px, py) {
    const {scale, width, topY, bottomY} = world;
    const m = world.petMargin ?? scale * 92;
    return {x: clamp(px, m, width - m), y: clamp(py, topY, bottomY)};
  }

  function resize(width, height, scale, topY, bottomY, {petMargin, ballMargin} = {}) {
    const ow = world.width || width, oh = world.height || height;
    Object.assign(world, {width, height, scale, topY, bottomY, petMargin, ballMargin});
    actor.x = actor.x ? actor.x * width / ow : width * 0.5;
    actor.y = actor.y ? actor.y * height / oh : (topY + bottomY) * 0.52;
    ({x: actor.x, y: actor.y} = bounds(actor.x, actor.y));
    const ballInset = ballMargin ?? 32;
    toy.x = clamp(toy.x ? toy.x * width / ow : actor.x + min(240, width * 0.28), ballInset, width - ballInset);
    toy.y = clamp(toy.y ? toy.y * height / oh : actor.y + 12, topY, bottomY);
    if (world.pointer) world.pointer = bounds(world.pointer.x, world.pointer.y);
    behavior.resetFeet();
    pose = behavior.evaluate(0);
  }

  function canGrabPet(x, y) {
    if (world.dragId !== null || world.grabId !== null) return false;
    if (yarnCarryWeight(play) === null && hypot(x - toy.x, y - toy.y) < 42) return false;
    return inPetGrabArea(x, y, petGrabArea(actor, world.scale, animal.species));
  }

  function inPetHover(x, y) {
    if (world.dragId !== null || world.grabId !== null) return false;
    if (animal.species !== '猫') return inPetGrabArea(x, y, petGrabArea(actor, world.scale, animal.species));
    const sc = max(0.4, world.scale);
    const hx = (x - actor.x) / (44 * sc);
    const hy = (y - (actor.y - 32 * sc)) / (38 * sc);
    return hx * hx + hy * hy <= 1;
  }

  function move(x, y, now, id) {
    rawCursor.known = true;
    const dt = max(0.008, (now - lastPointTime) / 1000);
    rawCursor.speed = hypot(x - rawCursor.x, y - rawCursor.y) / dt;
    if (rawCursor.speed > 20) lastUserMove = world.simTime;
    rawCursor.x = x; rawCursor.y = y; lastPointTime = now;
    if (world.dragId !== null && id === world.dragId) dragBall(toy, world, x, y, now);
    else if (world.grabId !== null && id === world.grabId) {
      petThrow.sample(x, y, now);
      behavior.drag?.(x, y);
    }
    else if (!napping && !play && !inPetHover(x, y)) behavior.point(x, y);
  }

  function press(x, y, now, id) {
    investigation = null;
    nextInvestigation = world.simTime + 8;
    if (yarnCarryWeight(play) === null && hypot(x - toy.x, y - toy.y) < 42) {
      if (autonomous) stopBallPlay();
      behavior.selectMode(autonomous || !playsBall(animal.species) ? 'follow' : 'tennis');
      world.dragId = id;
      toy.dragTrail = [{x: toy.x, y: toy.y, t: now}];
      move(x, y, now, id);
      return true;
    }
    if (canGrabPet(x, y)) {
      nap.reset();
      napping = false;
      world.grabId = id;
      petThrow.reset();
      petThrow.sample(x, y, now);
      behavior.grab?.(x, y);
      rawCursor.x = x; rawCursor.y = y; lastPointTime = now;
      return true;
    }
    if (napping) {
      napping = false;
      nap.reset();
    }
    behavior.selectMode('follow');
    move(x, y, now, id);
    world.ripple = {x, y, t: world.simTime};
    const p = world.pointer;
    if (p && hypot(actor.x - p.x, actor.y - p.y) < 64 * world.scale) behavior.selectMode(animal.tap);
    return false;
  }

  function release(now, id = world.dragId ?? world.grabId, allowPetThrow = true) {
    if (id !== null && id === world.grabId) {
      world.grabId = null;
      const fling = allowPetThrow ? petThrow.release(now) : null;
      petThrow.reset();
      if (fling) {
        stopBallPlay();
        world.pointer = null;
        encounter = {};
      }
      behavior.drop?.(fling);
      return;
    }
    if (id === null || id !== world.dragId) return;
    world.dragId = null;
    throwBall(toy, now);
    if (autonomous) {
      noticeBall();
    } else if (hypot(toy.vx, toy.vy) > 35) requestBallPlay('fetch');
  }

  function requestBallPlay(mode) {
    if (!playsBall(animal.species)) return false;
    request = {mode, until: world.simTime + 14};
    return true;
  }

  function stopBallPlay() {
    request = null;
    ballPlay.finish(0);
    localPlay = play = null;
  }

  function advance(dt, {slot = 0, companions = [], remotePlay, allowBallPlay = true, facilitySleep = false, landmarks, socializing = false,
    askForFood = false, foodCare = careStore, habitat = null, climate = null} = {}) {
    world.simTime += dt;
    passive = passiveSignals(companions,slot,observerId,singed);
    if (autonomous) gate.observe(companions,{pet_id:observerId,x:actor.x,y:actor.y,hidden:encounter.hidden},world.simTime,parameters());
    if (request && request.until <= world.simTime) request = null;
    const scale = world.scale;
    const held = world.grabId !== null || actor.lift > 0;
    const last = ballPrevious ?? {...toy};
    const ballGrounded = yarnCarryWeight(remotePlay ?? play) === null;
    if (ballGrounded) updateBall(toy, world, dt);
    const bumped = ballGrounded && hypot(toy.x - last.x, toy.y - last.y) > 0.4 * scale &&
      yarnTouchesPet(last, toy, actor, scale);
    ballPrevious = {x: toy.x, y: toy.y};
    if (isThrowing(actor)) {
      played = false;
      behavior.update(dt);
      pose = behavior.evaluate(dt);
      updateSingedPose(companions);
      return;
    }
    const napUpdate = facilitySleep || !allowIdleSleep ? {} : nap.advance(dt, actor, {cursor:rawCursor, scale, species:animal.species,
      canDoze: !play && inPetHover(rawCursor.x, rawCursor.y) &&
        ['idle','sit','pet','walk'].includes(actor.clip) && !actor.autoPlay,
      bumped, held});
    napping = Boolean(napUpdate.active);
    if (!held && (napUpdate.enter || napUpdate.wake)) {
      behavior.selectMode(napUpdate.enter ? 'sleep' : 'follow');
      world.pointer = null;
    }
    if (socialSlot !== slot) {
      companionsAI = createCompanionship(observerId);
      socialSlot = slot;
      social = createPetSocial(slot, random);
    }
    const traits = world.petPersonality ?? animal.personality ?? {};
    const curiosity = greetingCuriosity(traits);
    const socialOptions = {scale, curiosity, preferCat:animal.species === '鸭', encounterPeers:companions};
    const onFeet = !napping && !held && !facilitySleep && ['idle','sit','walk','jog','run'].includes(actor.clip);
    const self = {slot, pet_id:observerId, species:animal.species, x:actor.x,y:actor.y,yaw:actor.yaw,scale, airborne:held, is_duck:animal.species === '鸭',
      moving:actor.speed > 10 * scale, ball_reach:animal.ballReach, aerial_clear: Boolean(animal.intercept),
      ball_drive: world.petPersonality?.ballDrive ?? animal.personality?.ballDrive,
      play_available: onFeet};
    const managed = autonomous && !remotePlay;
    const signal = managed ? cue.read(world.simTime) : null;
    const parked = !world.pointer || hypot(world.pointer.x - actor.x, world.pointer.y - actor.y) < 52 * scale;
    let reacting = false;
    let foraging = null;
    let brainChoice = null;
    let socialPeers = companions;
    let socialEligible = onFeet;
    if (managed) {
      const drive = traits.ballDrive ?? 0.6;
      const nearby = hypot(actor.x - toy.x, actor.y - toy.y) <= yarnNoticeRadius(drive) * scale;
      const rolling = hypot(toy.vx, toy.vy) / scale;
      const onTask = play?.slot === slot && !held && !napping && !facilitySleep;
      const playEligible = playsBall(animal.species) && (self.play_available || onTask) && allowBallPlay &&
        world.dragId === null && actor.mode === 'follow';
      if (napUpdate.wake) {
        brain.feedback('woke');
        interest.recoverAfterSleep(drive);
      }
      const status = interest.advance(dt, nearby ? rolling : 0, traits.ballThreshold ?? 0.25, drive, {
        cue:playEligible && nearby ? signal : null, decay:traits.ballDecay, playful:traits.playful,
        canRecover:playEligible && nearby && !play && !encounter.active, approaching:play?.phase === 'seek',
        playing:Boolean(play?.has_struck), seed:play?.seed_interest === slot
      });
      actor.ballInterest = interest.value;
      const restFacts = {
        active: napping,
        enter: Boolean(napUpdate.enter),
        wake: Boolean(napUpdate.wake),
        canRest: allowIdleSleep && !held && !facilitySleep && world.dragId === null && !play &&
          ['idle','sit','walk','jog','run'].includes(actor.clip) && !actor.autoPlay
      };
      const available = socializing && onFeet && world.dragId === null && !play && !actor.autoPlay &&
        actor.mode === 'follow' && !wasBeingPetted && !feedingUntil &&
        !request && world.simTime - lastUserMove >= 1.2;
      const rate = climate ? activityRate(animal.species,climate.hour,climate.raining) : 1;
      foraging = forage.prepare(habitat, actor, animal.species, world, available);
      const facts = companionsAI.prepare({time:world.simTime, actor, peers:companions,
        species:animal.species, scale, traits, bounds, energy:careStore?.energy, available:available && !foraging?.hidden,
        shelter:foraging?.home, sheltered:foraging?.hidden, activityRate:rate});
      socialEligible = available && !foraging?.hidden;
      socialPeers = socialEligible ? facts.socialPeers : [];
      const socialPeek = socializing && companions.length
        ? social.peek(actor, socialPeers, socialOptions)
        : null;
      const socialFacts = socialPeek ? {available: socialEligible || social.holding, ...socialPeek} : null;
      const canExplore = Boolean(landmarks && !napping && !held && !facilitySleep &&
        world.dragId === null && !actor.autoPlay && world.simTime - lastUserMove >= 1.6);
      const exploreReady = Boolean(canExplore && !investigation && parked &&
        world.simTime - lastUserMove >= 2.5 && world.simTime >= nextInvestigation &&
        ['idle','sit'].includes(actor.clip));
      const exploreFacts = canExplore ? {
        available: true, active: Boolean(investigation), ready: exploreReady, interest: 0.6
      } : null;
      const feeding = feedingUntil > world.simTime;
      if (feedingUntil && !feeding) {
        feedingUntil = 0;
        if (!held && !napping) behavior.selectMode('follow');
      }
      const careFacts = careStore ? {
        hunger: careStore.hunger,
        energy: careStore.energy,
        affinity: careStore.affinity,
        canBeg: rawCursor.known && !napping && !held && !facilitySleep && !feeding && world.dragId === null &&
          !play && !actor.autoPlay && ['idle','sit','walk','jog','run','beg'].includes(actor.clip) &&
          foodRequest.available(world.simTime, careStore)
      } : null;
      const greetingAnimation = social.holding &&
        (actor.mode === animal.call || gate.player.clip === 'yawn');
      const brainBlocked = held || facilitySleep || feeding || world.dragId !== null ||
        (!napping && !napUpdate.enter && !greetingAnimation && !['follow','sit','sleep','beg'].includes(actor.mode));
      const antic = animal.species === '青蛙' && hunt.prepare(world.simTime,actor,companions,scale,
        available && !foraging?.hidden && !feeding);
      const choice = brain.decide({antic, species:animal.species,
        time:world.simTime, actor, toy, scale, bounds, traits,
        nearby: playEligible && !feeding && nearby, engaged: playEligible && !feeding && status.engaged,
        cue: playEligible && !feeding ? signal?.id : null,
        blocked: brainBlocked,
        committed: !feeding && play && (play.phase !== 'seek' || !play.free_play),
        rest: restFacts, companions:facts, foraging, activityRate:rate, social: socialFacts, explore: exploreFacts, care: careFacts
      });
      brainChoice = choice;
      const chase = choice.intent === 'chase' || choice.intent === 'intercept';
      reacting = choice.intent === 'watch' || choice.intent === 'evade';
      Object.assign(self, {play_available:playEligible, running:!actor.runTired && (actor.clip === 'run' && actor.speed > 80 * scale ||
        animal.species === '鸭' && actor.clip === 'jog' && actor.speed > 72 * scale),
        aerial_clear: Boolean(animal.intercept),
        agility:traits.agility, intercept:choice.intent === 'intercept',
        ball_interest:interest.value, want_yarn:chase && nearby, keeps_yarn:chase && status.engaged});
    }
    played = false;
    if (!remotePlay) {
      const result = ballPlay.advance(dt, {toy, pets:[self, ...companions], cursor:bounds(rawCursor.x, rawCursor.y),
        land: (x, y) => ({x:clamp(x, 32, world.width - 32), y:clamp(y,world.topY,world.bottomY)}),
        held: world.dragId !== null || !allowBallPlay,
        invited: request && request.until > world.simTime ? request.mode : self.want_yarn ? 'interested' : null,
        released: signal?.id, owner:slot});
      if (result.job && !localPlay) request = null;
      localPlay = result.job ?? null;
      played = Boolean(result.launched);
      if (managed && played) brain.feedback('contact');
    }
    play = remotePlay ?? localPlay;
    const ownPlay = playsBall(animal.species) && play?.slot === slot && self.play_available ? play : null;
    const strike = playsBall(animal.species) && play?.struck === slot ? play.strike_elapsed : null;
    const activePlay = Boolean(ownPlay || strike !== null || reacting);

    if (managed) world.pursuit = ownPlay?.phase === 'seek' ? pursuitSpeed(interest.value) :
      brain.state.intent === 'evade' ? 1 : undefined;
    const duckEnjoying = duckPetting.advance(dt, actor, rawCursor, scale, animal.species === '鸭' &&
      !napping && !activePlay && !held && !actor.autoPlay && world.dragId === null &&
      ['idle','sit','walk','wag','flap','dance','march','spin'].includes(actor.clip));
    const frogEnjoying = frogPetting.advance(dt, actor, rawCursor, scale, animal.species === '青蛙' &&
      !napping && !activePlay && !held && !actor.autoPlay && world.dragId === null &&
      ['idle','sit','walk','tilt','croak'].includes(actor.clip));
    const hamsterEnjoying = hamsterPetting.advance(dt, actor, rawCursor, scale, animal.species === '仓鼠' &&
      !napping && !activePlay && !held && !actor.autoPlay && world.dragId === null &&
      ['idle','sit','walk','nibble','stuff','wash','squeak'].includes(actor.clip));
    const petEnjoying = duckEnjoying || frogEnjoying || hamsterEnjoying;
    if (petEnjoying && !wasBeingPetted) {
      behavior.selectMode('sit');
      investigation = null;
    } else if (!petEnjoying && wasBeingPetted && actor.mode === 'sit' && !held && !napping) {
      behavior.selectMode('follow');
    }
    wasBeingPetted = petEnjoying;
    const socialAllowedByBrain = !managed || brainChoice?.intent === 'social';
    const socialBlocked = !socializing || !socialEligible || Boolean(play) || reacting || petEnjoying ||
      actor.autoPlay || actor.mode === 'tennis' || !socialAllowedByBrain;
    const interaction = managed && companionsAI.advance(brainChoice.intent, actor,
      socializing && !activePlay && !play && !held && !napping && !petEnjoying);
    const greeting = social.advance(dt, actor, socialPeers, {
      available: !socialBlocked, interrupt: !socializing || held || napping || Boolean(play) || reacting || petEnjoying || !socialAllowedByBrain,
      ready: actor.speed <= 1.5 && actor.blend >= 1 && ['idle','sit'].includes(actor.clip),
      ...socialOptions, interest:traits.ballDrive
    });
    const resource = managed && forage.advance(foraging,actor,animal.species,world,habitat,
      brainChoice.intent === 'forage' && !activePlay && !petEnjoying, interaction?.intent === 'retreat');
    if ((encounter.intent || encounter.resource) && !interaction && !resource) world.pointer = null;
    const surprise = hunt.advance(managed && brainChoice.intent === 'antic' && !play && !petEnjoying, actor, scale);
    encounter = surprise || interaction || (resource && {...resource,resource:true}) || greeting;
    if (interaction) {
      world.pursuit = interaction.pursuit;
    }
    if (managed && encounter.greet) brain.feedback('greeted');
    if (encounter.finished && !held && !napping) behavior.selectMode('follow');
    const face = (point, rate) => {
      if (point && hypot(point.x - actor.x, point.y - actor.y) > 3 * scale) {
        const angle = wrapAngle(Math.atan2(point.x - actor.x, point.y - actor.y) - actor.yaw);
        actor.yaw = wrapAngle(actor.yaw + clamp(angle, -dt * rate, dt * rate));
      }
    };
    const faceUser = rate => {
      const angle = wrapAngle(userFacingYaw(actor, rawCursor, scale) - actor.yaw);
      actor.yaw = wrapAngle(actor.yaw + clamp(angle, -dt * rate, dt * rate));
    };
    const wasDirect = world.directMove;
    const begging = foodRequest.advance(dt, (brainChoice?.intent === 'beg' || askForFood) && !activePlay &&
      !held && !napping && !petEnjoying && !encounter.active, world, behavior, animal, foodCare);
    const exploreAllowedByBrain = !managed || brainChoice?.intent === 'explore';
    if (!landmarks || world.simTime - lastUserMove < 1.6 || napping || held || activePlay || petEnjoying || actor.autoPlay || !exploreAllowedByBrain) {
      investigation = null;
    }
    if (landmarks && !investigation && parked && world.simTime - lastUserMove >= 2.5 && !actor.autoPlay && !held && !napping && !activePlay &&
        exploreAllowedByBrain && world.simTime >= nextInvestigation && ['idle','sit'].includes(actor.clip)) {
      const target = chooseInterestPoint(actor, {points:landmarks, bounds, scale, curiosity, previous:lastLandmark, random});
      investigation = {target, until:world.simTime + 8};
      nextInvestigation = world.simTime + 13 + random() * 8;
      if (actor.mode !== 'follow') behavior.selectMode('follow');
    }
    if (activePlay && !held) {
      if (actor.mode !== 'follow' || actor.autoPlay || actor.returning) behavior.selectMode('follow');
      const guide = reacting ? {target:brain.state.target, face:toy} : yarnPlayGuide(ownPlay, slot, actor, toy, bounds(rawCursor.x, rawCursor.y), scale, animal.ballReach);
      world.pointer = guide.target ? bounds(guide.target.x, guide.target.y) : null;
      world.directMove = Boolean(world.pointer);
      if (ownPlay?.phase !== 'pounce' && !world.pointer && actor.speed < 10 * scale) face(guide.face, 5.2);
      if (ownPlay?.phase === 'drop') face(rawCursor, 2.5);
    } else if (encounter.active) {
      if (encounter.target && actor.mode !== 'follow') behavior.selectMode('follow');
      world.pointer = encounter.target ? bounds(encounter.target.x, encounter.target.y) : null;
      world.directMove = Boolean(world.pointer);
      if (!world.pointer && actor.speed < 5 * scale) face(encounter.face, 4.2);
      if (encounter.greet && gate.test('greet',parameters(),world.simTime)) {
        if (behavior.playAction) behavior.playAction(animal.call);
        else behavior.selectMode(animal.call);
        gate.emit('social',world.simTime,parameters());
      }
    } else if (feedingUntil > world.simTime) {
      world.pointer = null;
      if (actor.mode !== 'eat') behavior.selectMode('eat');
      faceUser(2.8);
    } else if (begging) {
      world.pointer = begging.target && bounds(begging.target.x, begging.target.y);
      world.directMove = Boolean(world.pointer);
    } else if (napping || petEnjoying) {
      world.pointer = null;
      faceUser(napping ? 0.85 : 3.5);
    } else if (investigation) {
      const {target} = investigation;
      const arrived = hypot(target.x - actor.x, target.y - actor.y) < 22 * scale;
      if (arrived && !investigation.arrivedAt) {
        investigation.arrivedAt = world.simTime;
        lastLandmark = target;
      }
      if (!investigation.arrivedAt) {
        world.pointer = target;
        world.directMove = true;
      } else {
        world.pointer = null;
        face(target.feature?.focus ?? target.feature ?? target, 2.7);
        if (!investigation.acted && actor.speed < 5 * scale) {
          investigation.acted = true;
          const touch = target.feature?.kind === 'prop' && target.feature.focus &&
            hypot(target.feature.focus.x - actor.x, target.feature.focus.y - actor.y) < 73 * scale;
          behavior.selectMode(touch ? animal.tap : 'sit');
        }
      }
      if (world.simTime >= investigation.until || world.simTime - investigation.arrivedAt > 2.6) {
        if (managed && investigation.arrivedAt) brain.feedback('explored');
        investigation = null;
        world.pointer = null;
        if (actor.mode === 'sit') behavior.selectMode('follow');
      }
    }
    const mouseSpeed = rawCursor.speed;
    if (napping || activePlay) rawCursor.speed = 0;
    world.suppressBallDodge = managed || activePlay || napping;
    if (managed && ownPlay?.phase === 'pounce' && animal.species === '青蛙') behavior.resetFeet();
    behavior.update(dt);
    if (managed && !held && !encounter.hidden && companions.some(p => p.live)) {
      const spacing = petSpacing(actor,slot,companions.filter(p => p.live && !p.hidden),scale,dt);
      if (spacing.x || spacing.y) Object.assign(actor,bounds(actor.x + spacing.x,actor.y + spacing.y));
    }
    if (managed && ownPlay?.phase === 'pounce') moveAerial(animal, ownPlay, actor, toy, scale, dt, bounds);
    if (managed) moveStunt(ownPlay,actor,toy,scale,bounds);
    if (napping || activePlay) rawCursor.speed = mouseSpeed * Math.exp(-8 * dt);
    world.directMove = wasDirect;
    if (actor.clip === 'pet' || napUpdate.wake || (!begging && !napping && !activePlay && !encounter.active && !investigation &&
        !held && actor.speed < 5 * scale && ['idle','sit'].includes(actor.clip))) faceUser(2.5);
    pose = behavior.evaluate(dt);
    applyAttention(pose, actor, animal.species, encounter);
    if (resource) foragePose(pose,actor,animal.species,resource,scale);
    if (animal.species === '鸭') duckPetting.apply(pose, world.simTime);
    else if (animal.species === '青蛙') frogPetting.apply(pose, world.simTime);
    else if (animal.species === '仓鼠') hamsterPetting.apply(pose, world.simTime);
    pose = yarnPose(animal, pose, dt, actor, scale, ownPlay, strike, play?.contact ?? toy, managed ? ballPlayPose : yarnPlayPose);
    if (managed) companionsAI.applySweat(pose, socializing && !held && !encounter.hidden && !activePlay &&
      !napping && !petEnjoying && !begging && !feedingUntil && actor.mode === 'follow');
    if (managed) {
      pose = stuntPose(animal,pose,ownPlay,actor,toy,scale);
      hunt.apply(pose,actor,scale);
      if (!held && !napping && !feedingUntil && !petEnjoying) startled(pose,animal.species,observerId,companions);
    }
    pose = gate.player.apply(animal,pose,world.simTime,held || encounter.hidden);
    updateSingedPose(companions);
  }

  function switchAnimal(entry) {
    if (entry === animal) return;
    if (!animals.includes(entry)) throw Error('Unknown animal');
    // A coat change keeps the exact live player (including contact and phase).
    if (entry.createBehavior !== animal.createBehavior) {
      const {x, y, yaw} = actor;
      world.dragId = null;
      world.grabId = null;
      toy.dragTrail = [];
      world.pointer = null;
      rawCursor.speed = 0;
      nap.reset();
      napping = false;
      stopBallPlay();
      hunt.cancel();
      social = createPetSocial(socialSlot, random);
      forage = createForaging(observerId);
      companionsAI = createCompanionship(observerId);
      encounter = {};
      gate = resolveGraph(entry.species).createGate(random,world.simTime,onMotion);
      if (autonomous) {
        brain = createBrain(memory ?? careStore,resolveGraph(entry.species),random,gate);
        interest = createYarnInterest(random);
        ballPlay = createBallPlay(random, journal);
      }
      behavior = entry.createBehavior(entry, world, random);
      actor = Object.assign(behavior.actor, {x, y, yaw});
      pose = behavior.evaluate(0);
    } else {
      behavior.setPersonality?.(entry.personality);
    }
    animal = entry;
  }

  return {
    world, get actor() { return actor; }, get cat() { return actor; },
    get animal() { return animal; }, get pose() { return pose; },
    get play() { return play; }, get localPlay() { return localPlay; }, get playedBall() { return played; },
    get encounter() { return encounter; }, get napping() { return napping; },
    receive(contact){return gate.receive({...contact,to:observerId},world.simTime,parameters());},
    demonstrate(step){return gate.player.schedule(step,world.simTime);},
    get history(){return gate.inspect().history;},
    peerSnapshot(slot) {
      return {slot, live:true, clip:gate.player.clip ?? actor.clip, ...hunt.signal(), antics_blocked:Boolean(napping || feedingUntil || play),
        interactions:gate.packets(world.simTime),
        greeting_fire:greetingFire(animal,actor,pose,world.scale,gate.player.burst,'fire',gate.player.contact),
        ...(animal.species === '猫' ? tailTip(animal,actor,pose,world.scale) : {}),
        pet_id:observerId, species:animal.species, is_duck:animal.species === '鸭',
        x:actor.x, y:actor.y, yaw:actor.yaw, speed:actor.speed, scale:world.scale, moving:actor.speed > 10 * world.scale,
        curiosity:greetingCuriosity(world.petPersonality ?? animal.personality ?? {}),
        hidden:Boolean(encounter.hidden), airborne:world.grabId !== null || actor.lift > 0 || actor.clip === 'fly', play_available:false,
        available:!play && !napping && !feedingUntil && actor.mode === 'follow' && !actor.autoPlay,
        pursuing:encounter.intent === 'pursue' ? encounter.id : null, greeting_to:encounter.greetingTo,
        approaching:encounter.approaching,
        following:['trail','settle'].includes(encounter.intent) ? encounter.id : null,
        protected:encounter.intent === 'retreat' || companionsAI.protected, vocal:actor.clip === 'croak'};
    },
    get ecology() { return companionsAI.snapshot(); },
    get anticsHistory() { return journal.snapshot(); },
    get decision() { return brain.state; }, get care() { return careStore; }, noticeBall,
    canAskForFood: care => rawCursor.known && foodRequest.available(world.simTime, care),
    feed(amount = 0.42) {
      if (world.grabId !== null || actor.lift > 0) return false;
      napping = false;
      nap.reset();
      stopBallPlay();
      investigation = null;
      world.pointer = null;
      feedingUntil = world.simTime + 2.6;
      behavior.selectMode('eat');
      careStore?.feed?.(amount);
      brain.feedback('fed');
      return true;
    },
    resize, advance, move, press, release, switchAnimal, canGrabPet, inPetHover, requestBallPlay, stopBallPlay,
    selectMode(id) {
      if (id === 'tennis' && !playsBall(animal.species)) return;
      if (autonomous) stopBallPlay();
      if (napping && id !== 'sleep') {
        napping = false;
        nap.reset();
      }
      behavior.selectMode(id);
      if (id === animal.call) gate.emit('social',world.simTime,parameters());
    },
    setPersonality(p) {
      world.petPersonality = p;
      behavior.setPersonality?.(p);
      if (autonomous) actor.ballInterest = interest.value;
    }
  };
}

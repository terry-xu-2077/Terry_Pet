import {playsBall} from '../ball-play.js';
import {armLandingRoll, landingRollElapsed, landWithRoll} from '../roll.js';
import {advanceRunFatigue, ballIsApproaching, ballReactionDelay} from '../../engine/athletic-traits.js';
import {clinginess} from '../../engine/clingy.js';
import { updateDynamics, applyDynamics } from './dynamics.js';
import { steer } from '../../engine/motion.js';
import { ballTravel, hitBall, pouncePhase } from '../../toys/ball.js';
import { createPlayer } from '../../engine/runtime.js';
import { clipPet } from './interaction.js';
import { evalLocomotion } from './locomotion.js';
import { TAIL_BONES } from './skeleton.js';
import { personalities } from './personality.js';
import { DEG, clamp, mix, smoothstep, wrapAngle, follow, SE } from '../../engine/math.js';
const {sin, cos, abs, min, max, hypot, atan2} = Math;

const motion = {
  maxTurn: 540 * DEG, walk: 110, run: 570, accelerate: 1350, brake: 1850, decelerate: 1900,
  near: 115, far: 185
};

// The host supplies coordinates, elapsed time and toy state. No browser events here.
export function createCatBehavior(animal, world, random = Math.random) {
  return createPursuitBehavior(animal,world,random);
}

// State transitions, target selection and toy physics are independent of
// the animation provider. Companions supply their own gait and reactions.
export function createPursuitBehavior(animal,world,random=Math.random,dynamics) {
  const advanceDynamics=dynamics?.update??updateDynamics;
  const finishPose=dynamics?.apply??applyDynamics;
  const groom=dynamics?'groom':'wash', quietAction=dynamics?'groom':'knead';
  const player = createPlayer(animal, {
    sampleLive(name, progress) {
      if(name==='pounce'&&animal.sampleKick&&cat.pounce){
        return animal.sampleKick(progress,cat.pounce.phase);
      }
      if (name === 'walk' || name === 'run') {
        return dynamics ? animal.gaitPose(cat.gaitPhase,cat.gaitMix) : evalLocomotion(cat.gaitMix,cat.gaitPhase);
      }
      if (!dynamics && name === 'pet') return clipPet(progress, cat.petLean, cat.petWasSitting);
    },
    onEnd(finished) {
      if (cat.throwRoll?.clip === finished) cat.throwRoll = null;
      if (cat.mode === 'paw' || cat.mode === 'meow' || cat.mode === 'perform') cat.mode = 'follow';
      if (finished === 'wake') {
        cat.justWoke = true;
        cat.quirkCooldown = 0;
        cat.nextIdleAct = cat.restTime + 0.35 + random() * 0.65;
      }
    }
  });
  const {play: transitionTo, feet: footwork} = player;
  let personality = animal.personality ?? personalities.siamese;
  const cat = Object.assign(player.state, {
    x: 0, y: 0,
    yaw: 0, turnRate: 0,
    speed: 0, prevSpeed: 0,
    travelVx: 0, travelVz: 0,
    gaitMix: 0, gaitPhase: 0,
    mode: 'follow',
    restTime: 0, following: false, startDelay: 0,
    lookYaw: 0, brakeTilt: 0, bankRoll: 0, turnLead: 0, tailSpring: 0, tailTorque: 0, tailTime: 0,
    tailChainSide: Array(TAIL_BONES).fill(0), tailChainSideVel: Array(TAIL_BONES).fill(0),
    tailChainUp: Array(TAIL_BONES).fill(0), tailChainUpVel: Array(TAIL_BONES).fill(0),
    earSpring: 0, earVel: 0,
    blinkTimer: 0, nextBlink: 2.8, blinkDur: 0.18, blinkKind: 0,
    twitchTimer: 0, nextTwitch: 4.2, twitchSide: 1,
    petCharge: 0, petLean: 0, petWasSitting: false,
    quirkTried: false, quirkCooldown: 0, nextSitQuirk: 8,
    nextBallHit: 0, pendingHit: null, ballInReachFor: 0,
    runFatigue: 0, runTired: false,
    pounceCooldown: 0, pounceArmed: false, pounce: null,
    personality,
    ballInterest: clamp(personality.ballDrive * 0.78, 0.25, 0.95),
    autoPlay: false, returning: false, homeX: 0, homeY: 0,
    autoStretch: false, autoStretchTimer: 0, rollCooldown: 0, autoReturnClip: null, justWoke: false,
    meowTime: -1,
    grabbed: false, lift: 0, liftVel: 0, liftTarget: 0, grabOffX: 0, grabOffY: 0, grabMeowTimer: 0,
    throwVx: 0, throwVz: 0,
    swingX: 0, swingZ: 0, swingVx: 0, swingVz: 0, tailSwingX: 0, tailSwingVx: 0, prevVx: 0, prevVz: 0,
    nextIdleAct: mix(personality.idleMin, personality.idleMax, random())
  });
  const launchBallAway = (power, aim) => hitBall(world.toy, world, cat, power, random, aim);

  function setPersonality(next) {
    personality = next ?? personalities.siamese;
    cat.personality = personality;
    cat.ballInterest = clamp(mix(cat.ballInterest, personality.ballDrive * 0.78, 0.5), 0, 1);
  }

  function placeGrab(x, y) {
    const {scale, topY, bottomY, bounds} = world;
    const sc = max(0.4, scale);
    const neckY = 41 * sc * 0.927;
    const neckX = sin(cat.yaw) * 9 * sc;
    const defaultLift = 38;
    const desiredY = y + neckY + defaultLift * sc * 0.927;
    const p = bounds(x - neckX, desiredY);
    cat.x = p.x;
    cat.y = p.y;
    cat.liftTarget = clamp((cat.y - y - neckY) / (sc * 0.927), 8, 120);
  }

  function grab(x, y) {
    cat.throwRoll = null;
    cat.grabbed = true;
    cat.mode = 'follow';
    cat.following = false;
    cat.speed = 0;
    cat.autoPlay = false;
    cat.returning = false;
    cat.autoStretch = false;
    cat.autoReturnClip = null;
    cat.pounce = null;
    cat.pendingHit = null;
    cat.ballInReachFor = 0;
    cat.petCharge = 0;
    cat.liftVel = 0;
    placeGrab(x, y);
    cat._gx = cat.x;
    cat._gy = cat.y;
    transitionTo('idle', 0.16);
    if (cat.meowTime < 0 && random() < 0.45 + personality.talkative * 0.4) cat.meowTime = 0;
    cat.grabMeowTimer = 2.4 + random() * 3.0;
  }

  function drag(x, y) {
    if (!cat.grabbed) return;
    placeGrab(x, y);
  }

  function drop(fling) {
    if (!cat.grabbed) return;
    cat.grabbed = false;
    cat.liftTarget = 0;
    cat.liftVel = 0;
    armLandingRoll(cat, fling);
    cat.throwVx = clamp((fling ? fling.vx / world.scale : cat.travelVx) * 0.48, -420, 420);
    cat.throwVz = clamp((fling ? fling.vy / world.scale : cat.travelVz) * 0.42, -320, 320);
    cat.restTime = 0;
  }

  function selectMode(id, perform = false) {
    const {toy, simTime} = world;
    const alternate = dynamics?.alternateGreeting;
    // Hosts with a behavior canvas schedule greeting clips on their own timeline.
    if (alternate && id === animal.call && !cat.grabbed && !world.hasMotionGraph?.(animal)) {
      if (random() < alternate.chance) {
        id = alternate.clip;
        perform = true;
        if (cat.clip === id) cat.clipTime = 0;
      }
      if (perform || cat.clip === alternate.clip) {
        perform = true;
        cat.meowTime = -1;
      }
    }
    if ((id === 'meow' || id === 'greet') && !perform) {
      // Head-only meow overlays cleanly onto sit, walk, stretch, idle and grabbed without breaking posture.
      cat.meowTime = 0;
      if (!cat.grabbed && (cat.clip === 'sleep' || cat.clip === 'lieDown')) {
        cat.mode = 'follow';
        transitionTo('wake', 0.18);
      }
      return;
    }
    if (cat.grabbed) return;
    if (id==='trick' && animal.clips.trick) perform=true;
    cat.mode = perform ? 'perform' : id;
    cat.restTime = 0;
    cat.following = false;
    cat.petCharge = 0;
    cat.autoPlay = false;
    cat.returning = false;
    cat.autoStretch = false;
    cat.autoReturnClip = null;
    if (perform) {
      cat.speed = 0;
      cat.pendingHit = null;
      cat.petWasSitting = id === 'pet';
      cat.petLean = id === 'pet' ? 0.3 : 0;
      cat.pounce = id === 'pounce' ? {hitDone: false,phase:cat.gaitPhase} : null;
      transitionTo(id, 0.18);
    } else if (id === 'sit') transitionTo('sit', 0.22);
    else if (id === 'paw') transitionTo(sin(cat.yaw) >= 0 ? 'pawLeft' : 'pawRight', 0.10);
    else if (id === 'roll' || id === 'rollForward') {
      cat.mode = 'follow';
      cat.speed = 0;
      cat.rollCooldown = 7;
      transitionTo(id, 0.08);
    }
    else if (id === 'stretch') transitionTo('stretch', 0.22);
    else if (id === 'sleep') transitionTo('lieDown', 0.24);
    else if (id === 'drink') transitionTo('drink', 0.22);
    else if (id === 'eat' || id === 'beg') transitionTo(id, 0.22);
    else if (id === 'tennis') {
      if (!playsBall(animal.species)) return selectMode('follow');
      cat.ballInterest = 1;
      cat.nextBallHit = simTime;
      if (abs(toy.vx) < 20) toy.vx = toy.x > cat.x ? -95 : 95;
    } else if (id === 'follow') {
      cat.nextIdleAct = mix(personality.idleMin, personality.idleMax, random());
      if (cat.clip === 'sleep' || cat.clip === 'lieDown') transitionTo('wake', 0.18);
      else transitionTo('idle', 0.18);
    }
  }

  function update(dt) {
    if (!playsBall(animal.species)) cat.autoPlay = false;
    const {width, leftX = 0, scale, topY, bottomY, pointer, rawCursor, dragId, toy, simTime, bounds} = world;
    cat.quirkCooldown = max(0, cat.quirkCooldown - dt);
    if (cat.meowTime >= 0) {
      cat.meowTime += dt;
      if (cat.meowTime >= animal.clips[animal.call ?? 'meow'].duration) cat.meowTime = -1;
    }
    if (cat.grabbed) {
      player.advance(dt);
      cat.lift = mix(cat.lift, cat.liftTarget, follow(16, dt));
      const invScale = 1 / max(0.35, scale);
      cat.travelVx = ((cat.x - (cat._gx ?? cat.x)) * invScale) / max(0.008, dt);
      cat.travelVz = ((cat.y - (cat._gy ?? cat.y)) * invScale) / max(0.008, dt);
      cat._gx = cat.x; cat._gy = cat.y;
      const dragSpeed = hypot(cat.travelVx, cat.travelVz);
      if (dragSpeed > 35) {
        const err = wrapAngle(atan2(cat.travelVx, cat.travelVz) - cat.yaw);
        const gain = clamp(dragSpeed / 260, 0.35, 1.8);
        const targetRate = clamp(err * (9 + 7 * gain), -840 * DEG, 840 * DEG);
        cat.turnRate = mix(cat.turnRate, targetRate, follow(9, dt));
      } else {
        cat.turnRate *= Math.exp(-6.5 * dt);
      }
      cat.yaw = wrapAngle(cat.yaw + cat.turnRate * dt);
      cat.grabMeowTimer -= dt;
      if (cat.grabMeowTimer <= 0) {
        cat.grabMeowTimer = 2.6 + random() * 3.2;
        if (cat.meowTime < 0 && random() < 0.35 + personality.talkative * 0.45) cat.meowTime = 0;
      }
      advanceDynamics(cat, dt, {
        prevSpeed: 0, maxWalk: motion.walk, maxTurn: motion.maxTurn, yawErr: 0,
        random, scale, moved: 0, isSwiping: false, target: null, heading: cat.yaw, isSleeping: false
      });
      return;
    }
    cat._gx = cat.x; cat._gy = cat.y;
    if (cat.lift > 0) {
      player.advance(dt);
      cat.liftVel -= 880 * dt;
      cat.lift = max(0, cat.lift + cat.liftVel * dt);
      const nextP = bounds(cat.x + cat.throwVx * scale * dt, cat.y + cat.throwVz * scale * dt);
      cat.x = nextP.x; cat.y = nextP.y;
      cat.travelVx = cat.throwVx;
      cat.travelVz = cat.throwVz;
      const airDrag = Math.exp(-2.8 * dt);
      cat.throwVx *= airDrag;
      cat.throwVz *= airDrag;
      cat.turnRate *= Math.exp(-6.5 * dt);
      cat.yaw = wrapAngle(cat.yaw + cat.turnRate * dt);
      if (cat.lift === 0) {
        cat.liftVel = 0; cat.throwVx = 0; cat.throwVz = 0; cat.restTime = 0;
        landWithRoll(cat, selectMode);
      }
      advanceDynamics(cat, dt, {
        prevSpeed: 0, maxWalk: motion.walk, maxTurn: motion.maxTurn, yawErr: 0,
        random, scale, moved: 0, isSwiping: false, target: null, heading: cat.yaw, isSleeping: false
      });
      return;
    }
    cat.rollCooldown = max(0, cat.rollCooldown - dt);
    if (cat.rollCooldown === 0 && !world.suppressBallDodge && dragId === null && !cat.autoPlay &&
        (cat.clip === 'idle' || cat.clip === 'sit') && cat.mode === 'follow') {
      const dx = cat.x - toy.x, dy = cat.y - toy.y;
      const speedSq = toy.vx * toy.vx + toy.vy * toy.vy;
      const eta = speedSq > (240 * scale) ** 2 ? (dx * toy.vx + dy * toy.vy) / speedSq : -1;
      if (eta > 0.22 && eta < 0.48 && hypot(dx - toy.vx * eta, dy - toy.vy * eta) < 29 * scale) {
        const front = dx * sin(cat.yaw) + dy * cos(cat.yaw) < 0;
        if (!dynamics || dynamics.rollDodge) selectMode(front ? 'roll' : 'rollForward');
        else if (dynamics.startle) {
          cat.rollCooldown = 7;
          selectMode(dynamics.startle, true);
        }
      }
    }
    if (cat.clip === 'roll' || cat.clip === 'rollForward') {
      const elapsed = landingRollElapsed(cat, dt);
      const duration = animal.clips[cat.clip].duration;
      const direction = cat.clip === 'rollForward' ? 1 : -1;
      const travelled = q => smoothstep(0.06, 0.96, clamp(q)) * (dynamics?.dodgeDistance??122) * scale * direction;
      const distance = travelled((cat.clipTime + elapsed) / duration) - travelled(cat.clipTime / duration);
      const ground = bounds(cat.x + sin(cat.yaw) * distance, cat.y + cos(cat.yaw) * distance);
      cat.x = ground.x;
      cat.y = ground.y;
      player.advance(elapsed);
      return;
    }
    player.advance(dt);
    const curDef = animal.clips[cat.clip];

    // Head-petting detector (stroking cursor gently over the cat's head/back melts it into happy purrs!)
    const hoverX = (rawCursor.x - cat.x) / max(0.4, scale);
    const hoverY = (rawCursor.y - (cat.y - 32 * scale)) / max(0.4, scale);
    const inPetZone = (hoverX * hoverX) / (44 * 44) + (hoverY * hoverY) / (38 * 38) <= 1;
    const inPetExit = (hoverX * hoverX) / (58 * 58) + (hoverY * hoverY) / (50 * 50) <= 1;
    const canPet = (cat.mode === 'follow' || cat.mode === 'sit') && dragId === null
      && !cat.autoPlay;
    const stroking = canPet && (cat.clip === 'pet' ? inPetExit : inPetZone) && rawCursor.speed >= 15 && rawCursor.speed <= 520;
    rawCursor.speed *= Math.exp(-8 * dt);

    if (stroking) {
      cat.petCharge = min(1.5, cat.petCharge + dt * 3.4);
      cat.petLean = mix(cat.petLean, clamp(hoverX / 22, -1, 1), follow(8, dt));
    } else {
      cat.petCharge = max(0, cat.petCharge - dt * (cat.clip === 'pet' && inPetExit ? 0.8 : 2.6));
    }
    if (cat.clip !== 'pet' && cat.petCharge >= 0.62 && canPet && curDef.loop && !cat.autoStretch) {
      cat.petWasSitting = cat.clip === 'sit' || cat.clip === 'sleep';
      cat.following = false;
      transitionTo('pet', 0.34);
    } else if (cat.clip === 'pet' && cat.mode !== 'perform' && (cat.petCharge <= 0.08 || !canPet)) {
      transitionTo(cat.petWasSitting ? 'sit' : 'idle', 0.30);
    }
    const isPetting = cat.clip === 'pet';
    if (cat.autoStretch) {
      cat.autoStretchTimer -= dt;
      if (cat.clip !== 'stretch' || cat.autoStretchTimer <= 0) {
        const back = cat.autoReturnClip || 'idle';
        cat.autoStretch = false;
        cat.autoReturnClip = null;
        if (cat.clip === 'stretch') transitionTo(back, 0.24);
      }
    }

    const playingBall = cat.mode === 'tennis' || cat.autoPlay;
    if (!playingBall) cat.pounceArmed = false;
    const chasing = (cat.mode === 'follow' || playingBall) && !isPetting && !cat.autoStretch;
    const ballGroundX = toy.x;
    const ballGroundY = toy.y + 17 * scale;
    const shot = playingBall && !world.directMove && dragId === null
      ? world.planBallShot?.(cat, animal.id, 49 * scale) : null;
    const target = playingBall
      ? shot ? (shot.ready ? toy : shot.approach) : {x: ballGroundX, y: ballGroundY}
      : cat.returning ? {x: cat.homeX, y: cat.homeY} : pointer;

    let dx = 0, dy = 0, dist = 0, heading = cat.yaw;
    if (target) {
      dx = target.x - cat.x;
      dy = target.y - cat.y;
      dist = hypot(dx, dy);
      heading = atan2(dx, dy);
    }

    const dirY = abs(cos(heading));
    const direct = Boolean(world.directMove) && !playingBall && !cat.returning;
    const stopDist = shot ? (shot.ready ? 62 : 5) * scale
      : playingBall ? scale * mix(42, 28, dirY * dirY) : (direct ? scale * 8 : scale * 44);
    const startDist = stopDist + scale * (shot ? 3 : playingBall ? 14 : direct ? 4 : 18);

    if (chasing && target && (direct || !(cat.mode === 'follow' && !cat.autoPlay && !cat.returning && inPetZone && cat.speed < 15))) {
      if (dist > startDist) {
        cat.startDelay += dt;
        if (direct || cat.startDelay >= (playingBall ? 0.05 : 0.08)) cat.following = true;
      } else {
        cat.startDelay = 0;
        if (dist <= stopDist) {
          cat.following = false;
          if (cat.returning) {
            cat.returning = false;
            cat.restTime = 0;
            cat.nextIdleAct = mix(personality.idleMin, personality.idleMax, random());
          }
        }
      }
    } else {
      cat.following = false;
      cat.startDelay = 0;
    }

    const isSleeping = cat.clip === 'sleep' || cat.clip === 'lieDown';
    const isWaking   = cat.clip === 'wake';
    const isQuirk    = cat.clip === groom || cat.clip === quietAction;
    let isSwiping    = cat.clip === 'pawLeft' || cat.clip === 'pawRight' || cat.clip === 'pawBoth' || cat.clip === animal.ballStrike;
    let isPouncing   = cat.clip === 'pounce';

    // Hidden ball-interest fatigue while playing, and gradual recovery while resting.
    if (playingBall && dragId === null && !world.managedBallInterest) {
      cat.ballInterest = max(0, cat.ballInterest - dt * personality.ballDecay);
      if (cat.autoPlay && cat.ballInterest <= personality.ballThreshold && !isPouncing && !isSwiping) {
        cat.autoPlay = false;
        cat.returning = true;
        cat.pendingHit = null;
        cat.pounceArmed = false;
        cat.following = true;
      }
    } else if (!playingBall && !world.managedBallInterest) {
      const recoverRate = 0.018 + personality.ballDrive * 0.032;
      cat.ballInterest = min(1, cat.ballInterest + dt * recoverRate);
    }

    if (cat.following && isSleeping) transitionTo('wake', 0.16);
    if (cat.following && isQuirk) transitionTo('walk', 0.16);

    if (playingBall && !shot && dragId === null && dist < 24 * scale && dist > 0.5) {
      const push = (24 * scale - dist) * 6.5;
      toy.vx += (dx / dist) * push * dt * 12;
      toy.vy += (dy / dist) * push * dt * 12;
    }

    const yawToBall = dist > 14 * scale ? wrapAngle(heading - cat.yaw) : 0;

    // Active pounce with lead prediction & airborne homing
    const prevX = cat.x, prevY = cat.y;
    if (isPouncing) {
      const qP = curDef.duration > 0 ? cat.clipTime / curDef.duration : 1;
      if (cat.pounce) {
        const plant = animal.kickPlant ?? .73;
        const remLand = max(0, ((animal.sampleKick?pouncePhase:.72) - qP) * curDef.duration);
        const dampInt = ballTravel(remLand);
        const aimX = playingBall ? clamp(toy.x + toy.vx * dampInt, leftX + 96 * scale, leftX + width - 96 * scale) : (target ? target.x : cat.x);
        const aimY = playingBall ? clamp(ballGroundY + toy.vy * dampInt, topY, bottomY) : (target ? target.y : cat.y);
        const adx = aimX - cat.x, ady = aimY - cat.y;
        const aDist = hypot(adx, ady);
        const aHead = aDist > 4 ? atan2(adx, ady) : cat.yaw;

        const takeoff = animal.id === 'dino' ? 0.08 : 0.46;
        if (qP < takeoff) {
          if (aDist > 12 * scale) {
            const pErr = wrapAngle(aHead - cat.yaw);
            cat.yaw = wrapAngle(cat.yaw + clamp(pErr * 9, -540 * DEG, 540 * DEG) * dt);
          }
        } else if (qP >= takeoff && qP <= plant) {
          const pErr = wrapAngle(aHead - cat.yaw);
          cat.yaw = wrapAngle(cat.yaw + clamp(pErr * 6, -360 * DEG, 360 * DEG) * dt);
          const reach = animal.sampleKick ? 53 : 30;
          const landX = aimX - sin(cat.yaw) * reach * scale;
          const landY = aimY - cos(cat.yaw) * reach * SE * scale;
          const ldx = landX - cat.x, ldy = landY - cat.y;
          const lDist = hypot(ldx, ldy);
          const remT = max(0.04, (plant - qP) * curDef.duration);
          const moveStep = min(lDist, min(1150 * scale, lDist / remT * 1.15) * dt);
          if (lDist > 0.5) {
            const nextP = bounds(cat.x + (ldx / lDist) * moveStep, cat.y + (ldy / lDist) * moveStep);
            cat.x = nextP.x; cat.y = nextP.y;
          }
        }
        if (!cat.pounce.hitDone && qP >= (animal.sampleKick?pouncePhase:.71)) {
          cat.pounce.hitDone = true;
          if (playingBall && dragId === null && hypot(toy.x - cat.x, ballGroundY - cat.y) < stopDist + 68 * scale) {
            launchBallAway(2.8 + random() * 1.1);
            if (!world.managedBallInterest) cat.ballInterest = max(0, cat.ballInterest - (0.07 + personality.lazy * 0.06));
            cat.pounceArmed = true;
          }
        }
      }
      cat.speed = 0;
    } else if (cat.pounce) {
      cat.pounce = null;
    }

    // Conditional pounce trigger when target leaves close range
    if (animal.intercept === 'pounce' && playingBall && target && !shot
        && !isSleeping && !isWaking && !isPouncing) {
      if (dist < 100 * scale) {
        cat.pounceArmed = true;
      } else if (cat.pounceArmed && dist >= 145 * scale && !isSwiping) {
        cat.pounceArmed = false;
        const hasRunUp = !world.requirePounceRunUp || (cat.clip === 'run' && cat.speed > 85 * scale);
        if (hasRunUp && dist <= 320 * scale && abs(yawToBall) < 55 * DEG && simTime >= cat.pounceCooldown) {
          const eager = playingBall && cat.ballInterest >= 0.7 ? 0.25 + 0.3 * clinginess(personality) : 0;
          cat.pounceCooldown = simTime + (2.6 + random() * 2.8) * (1 - 0.5 * eager / 0.55);
          if (random() < 0.30 + personality.playful * 0.34 + eager) {
            cat.pounce = {phase:cat.gaitPhase,dist: clamp(dist - stopDist * 0.6, 80 * scale, 260 * scale), hitDone: false};
            cat.following = false;
            cat.speed = 0;
            isPouncing = true;
            transitionTo('pounce', 0.12);
          }
        }
      }
    }

    // Pending ball paw hit synced to clipTime
    if (cat.pendingHit) {
      if (!isSwiping || !playingBall || dragId !== null) {
        cat.pendingHit = null;
      } else {
        const qHit = curDef.duration > 0 ? cat.clipTime / curDef.duration : 1;
        if (!cat.pendingHit.fired && qHit < cat.pendingHit.hitQ && abs(yawToBall) > 4 * DEG) {
          cat.yaw = wrapAngle(cat.yaw + clamp(yawToBall * 7, -420 * DEG, 420 * DEG) * dt);
        }
        if (!cat.pendingHit.fired && qHit >= cat.pendingHit.hitQ) {
          cat.pendingHit.fired = true;
          if (shot ? shot.ready : dist < stopDist + 48 * scale) {
            launchBallAway(shot?.power ?? cat.pendingHit.power, shot?.aim);
            if (!world.managedBallInterest) cat.ballInterest = max(0, cat.ballInterest - (0.04 + personality.lazy * 0.05));
          }
        }
      }
    }

    // Ball paw swipe: ball on left -> right paw, ball on right -> left paw, center -> random paw
    const canSwipe = playingBall && dragId === null && !isSleeping && !isWaking && !isSwiping && !isPouncing
      && (shot ? shot.ready : dist < stopDist + 24 * scale) && abs(yawToBall) < (shot ? 28 : 55) * DEG;
    cat.ballInReachFor = canSwipe ? cat.ballInReachFor + dt : 0;
    const reaction = ballIsApproaching(cat, toy, scale) ? ballReactionDelay(personality.agility) : 0;
    if (canSwipe && cat.ballInReachFor >= reaction && simTime >= cat.nextBallHit) {
      cat.nextBallHit = simTime + 0.58 + random() * 0.47;
      const relX = toy.x - cat.x;
      const sideZone = 22 * scale;
      let hitClip;
      if (relX < -sideZone) hitClip = 'pawRight';
      else if (relX > sideZone) hitClip = 'pawLeft';
      else {
        const r = random();
        hitClip = r < 0.38 ? 'pawLeft' : (r < 0.76 ? 'pawRight' : 'pawBoth');
      }
      const power = hitClip === 'pawBoth' ? 0.65 + random() * 0.95 : 0.35 + random() * 1.15;
      cat.pendingHit = {clip: hitClip, power, fired: false, hitQ: hitClip === 'pawBoth' ? 0.42 : 0.40};
      cat.following = false;
      cat.speed *= 0.25;
      isSwiping = true;
      transitionTo(animal.ballStrike ?? hitClip, 0.08);
    }

    // Steering & locomotion
    const canMove = chasing && !isSleeping && !isWaking && !isSwiping && !isPouncing;
    const ballAim = playingBall && (shot ? shot.ready : dist > 16 * scale && dist < stopDist + 48 * scale);
    const movement = steer(cat, dt, animal.pace ? {...motion,...animal.pace} : motion, {
      heading, canMove, aim: ballAim, dist, stopDist, scale, speedFactor: world.speedFactor,
      pursuit: world.pursuit,
      bounds, externalMotion: isPouncing, runTired: cat.runTired
    });
    const moved = hypot(cat.x - prevX, cat.y - prevY);
    const invScale = 1 / max(0.35, scale);
    cat.travelVx = ((cat.x - prevX) * invScale) / max(0.004, dt);
    cat.travelVz = ((cat.y - prevY) * invScale) / max(0.004, dt);

    advanceDynamics(cat, dt, {
      ...movement, random, scale, moved, canMove, isSwiping, target, heading, isSleeping,
      graphManaged:world.hasMotionGraph?.(animal)
    });

    advanceRunFatigue(cat, dt, canMove && cat.gaitMix > 0.45, personality.endurance);

    // Rest timers pause during wash/knead.
    if (canMove) {
      if (cat.speed > 10 * scale) {
        cat.restTime = 0;
        cat.quirkTried = false;
        const alreadyMoving = cat.clip === 'walk' || cat.clip === 'run';
        const targetGait = cat.gaitMix > 0.45 && (!world.requirePounceRunUp || alreadyMoving) ? 'run' : 'walk';
        if (cat.clip !== targetGait) transitionTo(targetGait, 0.14);
      } else {
        if (cat.clip === 'walk' || cat.clip === 'run') transitionTo('idle', 0.18);
        if (cat.mode === 'follow' && !cat.autoPlay && !cat.returning && !isQuirk) {
          cat.restTime += dt;
          const sleepAt = world.allowIdleSleep === false ? Infinity : mix(34, 24, personality.lazy);
          const kneadAt = sleepAt - 6;
          if (cat.clip === 'loading' && cat.clipTime > animal.clips.loading.duration) {
            transitionTo('sit', 0.24);
          } else if (cat.restTime > kneadAt && cat.clip === 'sit' && !cat.quirkTried) {
            cat.quirkTried = true;
            transitionTo(quietAction, 0.22);
          } else if (cat.restTime > sleepAt && cat.clip === 'sit') {
            transitionTo('lieDown', 0.25);
          } else if ((cat.clip === 'idle' || cat.clip === 'sit') && cat.restTime < kneadAt && cat.restTime >= cat.nextIdleAct && cat.quirkCooldown <= 0) {
            // Personality-driven autonomous idle behaviors: meow, stretch, or wander off to play with the ball.
            cat.nextIdleAct = cat.restTime + mix(personality.idleMin, personality.idleMax, random());
            const canBall = playsBall(animal.species) && world.allowIdleBallPlay !== false && dragId === null
              && cat.ballInterest >= personality.ballThreshold + 0.18;
            const wMeow = personality.talkative;
            const wStretch = (0.30 + personality.lazy * 0.65) + (cat.justWoke ? 7 : 0);
            const wBall = canBall ? personality.playful * personality.ballDrive * 1.15 : 0;
            cat.justWoke = false;
            const totalW = wMeow + wStretch + wBall;
            const pick = random() * totalW;
            if (pick < wMeow) {
              cat.quirkCooldown = 4.5 + random() * 3.5;
              cat.meowTime = 0;
            } else if (pick < wMeow + wStretch) {
              cat.quirkCooldown = 5.5 + random() * 4;
              cat.autoStretch = true;
              cat.autoStretchTimer = animal.clips.stretch.duration;
              cat.autoReturnClip = cat.clip;
              transitionTo('stretch', 0.22);
            } else if (canBall) {
              cat.autoPlay = true;
              cat.homeX = cat.x;
              cat.homeY = cat.y;
              cat.nextBallHit = simTime;
              cat.restTime = 0;
              cat.quirkCooldown = 3;
              if (abs(toy.vx) < 20) toy.vx = toy.x > cat.x ? -75 : 75;
            }
          } else if (cat.clip === 'sit' && cat.restTime > cat.nextSitQuirk && cat.quirkCooldown <= 0) {
            cat.quirkCooldown = 6 + random() * 4;
            cat.nextSitQuirk = cat.restTime + 4 + random() * 4;
            transitionTo(random() < 0.55 ? 'loading' : groom, 0.24);
          } else if (cat.restTime > 5 && cat.clip === 'idle') {
            // Mouse still for 5s -> sit down
            cat.nextSitQuirk = cat.restTime + 2.5 + random() * 2.5;
            transitionTo('sit', 0.28);
          }
        }
      }
    }
  }

  function point(x, y) {
    if ((cat.mode === 'sleep' || cat.mode === 'sit') && cat.clipTime > 1.2 && cat.clip !== 'pet') {
      cat.mode = 'follow';
    }
    if (cat.mode === 'follow') {
      cat.autoPlay = false;
      cat.returning = false;
      cat.autoStretch = false;
      cat.autoReturnClip = null;
      world.pointer = world.bounds(x, y + 14 * world.scale);
      if (cat.clip !== 'pet') cat.restTime = 0;
    }
  }

  function evaluate(dt) {
    return finishPose(cat, player.current(), footwork, world.scale, dt);
  }

  return {
    actor: cat, selectMode, playAction: id => selectMode(id, true),
    setPersonality, grab, drag, drop, update, evaluate, point, resetFeet: () => footwork.reset()
  };
}

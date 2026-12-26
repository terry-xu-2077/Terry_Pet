import { updateDynamics, applyDynamics } from './dynamics.js';
import { steer } from '../../engine/motion.js';
import { ballTravel, hitBall } from '../../toys/ball.js';
import { createPlayer } from '../../engine/runtime.js';
import { clipPet } from './interaction.js';
import { evalLocomotion } from './locomotion.js';
import { DEG, clamp, mix, wrapAngle, follow, SE } from '../../engine/math.js';
const {sin, cos, abs, min, max, hypot, atan2} = Math;

const motion = {
  maxTurn: 540 * DEG, walk: 110, run: 570, accelerate: 1350, brake: 1850, decelerate: 1900,
  near: 115, far: 185
};

// The host supplies coordinates, elapsed time and toy state. No browser events here.
export function createCatBehavior(animal, world, random = Math.random) {
  const player = createPlayer(animal, {
    sampleLive(name, progress) {
      if (name === 'walk' || name === 'run') return evalLocomotion(cat.gaitMix, cat.gaitPhase);
      if (name === 'pet') return clipPet(progress, cat.petLean, cat.petWasSitting);
    },
    onEnd() {
      if (cat.mode === 'paw' || cat.mode === 'meow') cat.mode = 'follow';
    }
  });
  const {play: transitionTo, feet: footwork} = player;
  const cat = Object.assign(player.state, {
    x: 0, y: 0,
    yaw: 0, turnRate: 0,
    speed: 0, prevSpeed: 0,
    travelVx: 0, travelVz: 0,
    gaitMix: 0, gaitPhase: 0,
    mode: 'follow',
    restTime: 0, following: false, startDelay: 0,
    lookYaw: 0, brakeTilt: 0, bankRoll: 0, turnLead: 0, tailSpring: 0, tailTorque: 0,
    earSpring: 0, earVel: 0,
    blinkTimer: 0, nextBlink: 2.8, blinkDur: 0.18, blinkKind: 0,
    twitchTimer: 0, nextTwitch: 4.2, twitchSide: 1,
    petCharge: 0, petLean: 0, petWasSitting: false,
    quirkTried: false, quirkCooldown: 0, nextSitQuirk: 8,
    nextBallHit: 0, pendingHit: null,
    pounceCooldown: 0, pounceArmed: false, pounce: null
  });
  const launchBallAway = power => hitBall(world.toy, world, cat, power, random);

  function selectMode(id) {
    const {toy, simTime} = world;
    cat.mode = id;
    cat.restTime = 0;
    cat.following = false;
    cat.petCharge = 0;
    if (id === 'sit') transitionTo('sit', 0.22);
    else if (id === 'paw') transitionTo(sin(cat.yaw) >= 0 ? 'pawLeft' : 'pawRight', 0.10);
    else if (id === 'meow') transitionTo('meow', 0.12);
    else if (id === 'roll') transitionTo('roll', 0.18);
    else if (id === 'stretch') transitionTo('stretch', 0.22);
    else if (id === 'sleep') transitionTo('lieDown', 0.24);
    else if (id === 'tennis') {
      cat.nextBallHit = simTime;
      if (abs(toy.vx) < 20) toy.vx = toy.x > cat.x ? -95 : 95;
    } else if (id === 'follow') {
      if (cat.clip === 'sleep' || cat.clip === 'lieDown') transitionTo('wake', 0.18);
      else transitionTo('idle', 0.18);
    }
  }

  function update(dt) {
    const {width, scale, topY, bottomY, pointer, rawCursor, dragId, toy, simTime, bounds} = world;
    cat.quirkCooldown = max(0, cat.quirkCooldown - dt);
    player.advance(dt);
    const curDef = animal.clips[cat.clip];

    // Head-petting detector (stroking cursor gently over the cat's head/back melts it into happy purrs!)
    const hoverX = (rawCursor.x - cat.x) / max(0.4, scale);
    const hoverY = (rawCursor.y - (cat.y - 32 * scale)) / max(0.4, scale);
    const inPetZone = (hoverX * hoverX) / (44 * 44) + (hoverY * hoverY) / (38 * 38) <= 1;
    const inPetExit = (hoverX * hoverX) / (58 * 58) + (hoverY * hoverY) / (50 * 50) <= 1;
    const canPet = (cat.mode === 'follow' || cat.mode === 'sit') && dragId === null
      && cat.clip !== 'pounce' && cat.clip !== 'wake' && cat.clip !== 'roll';
    const stroking = canPet && (cat.clip === 'pet' ? inPetExit : inPetZone) && rawCursor.speed >= 15 && rawCursor.speed <= 520;
    rawCursor.speed *= Math.exp(-8 * dt);

    if (stroking) {
      cat.petCharge = min(1.5, cat.petCharge + dt * 3.4);
      cat.petLean = mix(cat.petLean, clamp(hoverX / 22, -1, 1), follow(8, dt));
    } else {
      cat.petCharge = max(0, cat.petCharge - dt * (cat.clip === 'pet' && inPetExit ? 0.8 : 2.6));
    }
    if (cat.clip !== 'pet' && cat.petCharge >= 0.62 && canPet) {
      cat.petWasSitting = cat.clip === 'sit' || cat.clip === 'sleep' || cat.clip === 'lieDown';
      cat.following = false;
      cat.speed = 0;
      transitionTo('pet', 0.20);
    } else if (cat.clip === 'pet' && (cat.petCharge <= 0.08 || !canPet)) {
      transitionTo(cat.petWasSitting ? 'sit' : 'idle', 0.24);
    }
    const isPetting = cat.clip === 'pet';

    const chasing = (cat.mode === 'follow' || cat.mode === 'tennis') && !isPetting;
    const ballGroundX = toy.x;
    const ballGroundY = toy.y + 17 * scale;
    const target = cat.mode === 'tennis' ? {x: ballGroundX, y: ballGroundY} : pointer;

    let dx = 0, dy = 0, dist = 0, heading = cat.yaw;
    if (target) {
      dx = target.x - cat.x;
      dy = target.y - cat.y;
      dist = hypot(dx, dy);
      heading = atan2(dx, dy);
    }

    const dirY = abs(cos(heading));
    const stopDist  = cat.mode === 'tennis' ? scale * mix(42, 28, dirY * dirY) : scale * 44;
    const startDist = stopDist + scale * (cat.mode === 'tennis' ? 14 : 18);

    if (chasing && target && !(cat.mode === 'follow' && inPetZone && cat.speed < 15)) {
      if (dist > startDist) {
        cat.startDelay += dt;
        if (cat.startDelay >= (cat.mode === 'tennis' ? 0.05 : 0.08)) cat.following = true;
      } else {
        cat.startDelay = 0;
        if (dist <= stopDist) cat.following = false;
      }
    } else {
      cat.following = false;
      cat.startDelay = 0;
    }

    const isSleeping = cat.clip === 'sleep' || cat.clip === 'lieDown';
    const isWaking   = cat.clip === 'wake';
    const isQuirk    = cat.clip === 'wash' || cat.clip === 'knead';
    let isSwiping    = cat.clip === 'pawLeft' || cat.clip === 'pawRight' || cat.clip === 'pawBoth';
    let isPouncing   = cat.clip === 'pounce';

    if (cat.following && isSleeping) transitionTo('wake', 0.16);
    if (cat.following && isQuirk) transitionTo('walk', 0.16);

    if (cat.mode === 'tennis' && dragId === null && dist < 24 * scale && dist > 0.5) {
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
        const remLand = max(0, (0.72 - qP) * curDef.duration);
        const dampInt = ballTravel(remLand);
        const aimX = cat.mode === 'tennis' ? clamp(toy.x + toy.vx * dampInt, 96 * scale, width - 96 * scale) : (target ? target.x : cat.x);
        const aimY = cat.mode === 'tennis' ? clamp(ballGroundY + toy.vy * dampInt, topY, bottomY) : (target ? target.y : cat.y);
        const adx = aimX - cat.x, ady = aimY - cat.y;
        const aDist = hypot(adx, ady);
        const aHead = aDist > 4 ? atan2(adx, ady) : cat.yaw;

        if (qP < 0.46) {
          if (aDist > 12 * scale) {
            const pErr = wrapAngle(aHead - cat.yaw);
            cat.yaw = wrapAngle(cat.yaw + clamp(pErr * 9, -540 * DEG, 540 * DEG) * dt);
          }
        } else if (qP >= 0.46 && qP <= 0.73) {
          const pErr = wrapAngle(aHead - cat.yaw);
          cat.yaw = wrapAngle(cat.yaw + clamp(pErr * 6, -360 * DEG, 360 * DEG) * dt);
          const landX = aimX - sin(cat.yaw) * 30 * scale;
          const landY = aimY - cos(cat.yaw) * 30 * SE * scale;
          const ldx = landX - cat.x, ldy = landY - cat.y;
          const lDist = hypot(ldx, ldy);
          const remT = max(0.04, (0.73 - qP) * curDef.duration);
          const moveStep = min(lDist, min(1150 * scale, lDist / remT * 1.15) * dt);
          if (lDist > 0.5) {
            const nextP = bounds(cat.x + (ldx / lDist) * moveStep, cat.y + (ldy / lDist) * moveStep);
            cat.x = nextP.x; cat.y = nextP.y;
          }
        }
        if (!cat.pounce.hitDone && qP >= 0.71) {
          cat.pounce.hitDone = true;
          if (cat.mode === 'tennis' && dragId === null && hypot(toy.x - cat.x, ballGroundY - cat.y) < stopDist + 68 * scale) {
            launchBallAway(2.8 + random() * 1.1);
            cat.pounceArmed = true;
          }
        }
      }
      cat.speed = 0;
    } else if (cat.pounce) {
      cat.pounce = null;
    }

    // Conditional pounce trigger when target leaves close range
    if (chasing && target && !isSleeping && !isWaking && !isPouncing) {
      if (dist < 100 * scale) {
        cat.pounceArmed = true;
      } else if (cat.pounceArmed && dist >= 145 * scale && !isSwiping) {
        cat.pounceArmed = false;
        if (dist <= 320 * scale && abs(yawToBall) < 55 * DEG && simTime >= cat.pounceCooldown) {
          cat.pounceCooldown = simTime + 2.6 + random() * 2.8;
          if (random() < 0.48) {
            cat.pounce = {dist: clamp(dist - stopDist * 0.6, 80 * scale, 260 * scale), hitDone: false};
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
      if (!isSwiping || cat.mode !== 'tennis' || dragId !== null) {
        cat.pendingHit = null;
      } else {
        const qHit = curDef.duration > 0 ? cat.clipTime / curDef.duration : 1;
        if (!cat.pendingHit.fired && qHit < cat.pendingHit.hitQ && abs(yawToBall) > 4 * DEG) {
          cat.yaw = wrapAngle(cat.yaw + clamp(yawToBall * 7, -420 * DEG, 420 * DEG) * dt);
        }
        if (!cat.pendingHit.fired && qHit >= cat.pendingHit.hitQ) {
          cat.pendingHit.fired = true;
          if (dist < stopDist + 48 * scale) launchBallAway(cat.pendingHit.power);
        }
      }
    }

    // Ball paw swipe: ball on left -> right paw, ball on right -> left paw, center -> random paw
    if (cat.mode === 'tennis' && dragId === null && !isSleeping && !isWaking && !isSwiping && !isPouncing
        && dist < stopDist + 24 * scale && abs(yawToBall) < 55 * DEG && simTime >= cat.nextBallHit) {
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
      transitionTo(hitClip, 0.08);
    }

    // Steering & locomotion
    const canMove = chasing && !isSleeping && !isWaking && !isSwiping && !isPouncing;
    const ballAim = cat.mode === 'tennis' && dist > 16 * scale && dist < stopDist + 48 * scale;
    const movement = steer(cat, dt, motion, {
      heading, canMove, aim: ballAim, dist, stopDist, scale, speedFactor: world.speedFactor,
      bounds, externalMotion: isPouncing
    });
    const moved = hypot(cat.x - prevX, cat.y - prevY);
    const invScale = 1 / max(0.35, scale);
    cat.travelVx = ((cat.x - prevX) * invScale) / max(0.004, dt);
    cat.travelVz = ((cat.y - prevY) * invScale) / max(0.004, dt);

    updateDynamics(cat, dt, {
      ...movement, random, scale, moved, isSwiping, target, heading, isSleeping
    });

    // Rest timers pause during wash/knead.
    if (canMove) {
      if (cat.speed > 10 * scale) {
        cat.restTime = 0;
        cat.quirkTried = false;
        const targetGait = cat.gaitMix > 0.45 ? 'run' : 'walk';
        if (cat.clip !== targetGait) transitionTo(targetGait, 0.14);
      } else {
        if (cat.clip === 'walk' || cat.clip === 'run') transitionTo('idle', 0.18);
        if (cat.mode === 'follow' && !isQuirk) {
          cat.restTime += dt;
          // Seated idle quirks: curious head-tilt (loading) or paw-licking (wash), then back to sit
          if (cat.clip === 'sit' && cat.restTime > cat.nextSitQuirk && cat.quirkCooldown <= 0) {
            cat.quirkCooldown = 6 + random() * 4;
            cat.nextSitQuirk = cat.restTime + 4 + random() * 4;
            transitionTo(random() < 0.55 ? 'loading' : 'wash', 0.24);
          } else if (cat.clip === 'loading' && cat.clipTime > animal.clips.loading.duration) {
            transitionTo('sit', 0.24);
          } else if (cat.restTime > 28 && cat.clip === 'sit' && !cat.quirkTried) {
            cat.quirkTried = true;
            transitionTo('knead', 0.22);
          } else if (cat.restTime > 34 && cat.clip === 'sit') {
            transitionTo('lieDown', 0.25);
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
      world.pointer = world.bounds(x, y + 14 * world.scale);
      if (cat.clip !== 'pet') cat.restTime = 0;
    }
  }

  function evaluate(dt) {
    return applyDynamics(cat, player.current(), footwork, world.scale, dt);
  }

  return {actor: cat, selectMode, update, evaluate, point, resetFeet: () => footwork.reset()};
}

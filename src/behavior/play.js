import {takeoff as frogTakeoff} from '../animals/frog/clips.js';
import {smoothstep} from '../engine/math.js';
import {createYarnPlay, moveYarnPounce, pounceLeap, yarnPlayPose} from '../toys/yarn-play.js';

export function aerialLeap(species) {
  return ['猫','青蛙','小恐龙'].includes(species) ? pounceLeap : null;
}

export function pursuitSpeed(interest) {
  return interest < 0.40 ? 0 : 0.72 + 0.28 * smoothstep(0.40, 0.85, interest);
}

export function createBallPlay(random = Math.random, journal = null) {
  return createYarnPlay(random, {
    interestDriven: true, journal,
    aerial: {
      canStart(pet, range, angle, speed) {
        const reach = range / pet.scale;
        return Boolean(aerialLeap(pet.species ?? '猫')) && pet.running && pet.aerial_clear !== false &&
          pet.ball_interest >= 0.46 && angle < 0.76 && reach >= 68 && reach <= 265 && speed <= 450 * pet.scale;
      }
    }
  });
}

export function moveAerial(animal, job, actor, toy, scale, dt, bounds) {
  if (!animal.intercept || !aerialLeap(animal.species)) return;
  moveYarnPounce(job, actor, toy, scale, dt, bounds, animal.sampleKick?53:animal.ballReach,
    animal.species === '青蛙' ? frogTakeoff : animal.id === 'dino' ? 0.08 : 0.46,animal.kickPlant);
}

export {yarnPlayPose as ballPlayPose};

import {duckClips} from '../animals/duckling/clips.js';
import {LANDING, TAKEOFF} from '../animals/duckling/locomotion.js';
import {takeoff as frogTakeoff} from '../animals/frog/clips.js';
import {clamp, smoothstep, wrapAngle} from '../engine/math.js';
import {ballTravel} from '../toys/ball.js';
import {createYarnPlay, moveYarnPounce, pounceLeap, yarnPlayPose} from '../toys/yarn-play.js';

const flightDuration = duckClips.fly.duration;
const flightImpact = flightDuration * LANDING;
const flight = {duration: flightDuration, impact: flightImpact, reach: 65, strength: 1.30};

export function aerialLeap(species) {
  if (species === '鸭') return flight;
  if (['猫','青蛙','犬','小恐龙','兔子','小鸡','玄凤鹦鹉','小羊','玉米蛇','螃蟹','蜗牛','蜜蜂','乌龟','守宫','变色龙','浣熊'].includes(species)) return pounceLeap;
  return null;
}

export function pursuitSpeed(interest) {
  return interest < 0.40 ? 0 : 0.72 + 0.28 * smoothstep(0.40, 0.85, interest);
}

export function createBallPlay(random = Math.random, journal = null) {
  return createYarnPlay(random, {
    interestDriven: true, journal,
    aerial: {
      canStart(pet, range, angle, speed) {
        if (pet.species === '仓鼠') return false;
        const minInterest = pet.is_duck ? 0.40 : 0.46;
        const maxAngle = pet.is_duck ? 0.80 : 0.76;
        if (!pet.running || pet.aerial_clear === false || pet.ball_interest < minInterest || angle >= maxAngle) return false;
        const reach = range / pet.scale;
        return pet.is_duck ? reach >= 68 && reach <= 310 && speed <= 450 * pet.scale :
          reach >= 68 && reach <= 265 && speed <= 450 * pet.scale;
      },
      flight
    }
  });
}

export function moveAerial(animal, job, actor, toy, scale, dt, bounds) {
  if (!animal.intercept) return;
  if (animal.species !== '鸭') {
    moveYarnPounce(job, actor, toy, scale, dt, bounds, animal.ballReach,
      animal.species === '青蛙' ? frogTakeoff : animal.id==='dino' ? 0.08 : 0.46);
    return;
  }
  const elapsed = job.elapsed;
  if (elapsed > flightImpact) return;
  const lead = ballTravel(flightImpact - elapsed);
  const x = toy.x + toy.vx * lead, y = toy.y + toy.vy * lead;
  const bearing = Math.atan2(x - actor.x, y - actor.y);
  const turn = (elapsed < TAKEOFF * flightDuration ? 8 : 4) * dt;
  actor.yaw = wrapAngle(actor.yaw + clamp(wrapAngle(bearing - actor.yaw), -turn, turn));
  const bill = animal.solve(animal.sample('fly', LANDING, actor.yaw)).joints.bill;
  const end = bounds(x - bill.x * scale, y - bill.y * scale);
  const dx = end.x - actor.x, dy = end.y - actor.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= 0.5) return;
  const takeoff = flightDuration * TAKEOFF;
  const speed = elapsed < takeoff ? 165 * scale : 620 * scale;
  const step = Math.min(1, speed * dt / distance, dt / Math.max(dt, flightImpact - elapsed));
  Object.assign(actor, bounds(actor.x + dx * step, actor.y + dy * step));
  actor.speed = 0;
}

export function ballPlayPose(animal, pose, job, strike) {
  if (animal.species !== '鸭' || job?.phase !== 'pounce') return yarnPlayPose(animal, pose, job, strike);
  const progress = clamp(job.elapsed / flightDuration);
  const blend = smoothstep(0, 0.10, progress) * (1 - smoothstep(0.88, 1, progress));
  return animal.pose.lerp(pose, animal.sample('fly', progress, pose.root.yaw), blend);
}

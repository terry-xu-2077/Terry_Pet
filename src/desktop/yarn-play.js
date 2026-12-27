import {duckClips} from '../animals/duckling/clips.js';
import {LANDING, TAKEOFF} from '../animals/duckling/locomotion.js';
import {clamp, smoothstep, wrapAngle} from '../engine/math.js';
import {ballTravel} from '../toys/ball.js';
import {createYarnPlay, moveYarnPounce, yarnPlayPose} from '../toys/yarn-play.js';

const flightDuration = duckClips.fly.duration;
const flightImpact = flightDuration * LANDING;

export function desktopYarnBounds(display, fallbackScale = 1) {
  const {workLeft = display.left, workTop = display.top, workRight = display.right,
    workBottom = display.bottom, scale = fallbackScale} = display;
  const margin = Math.min(28 * scale, (workBottom - workTop) * 0.22, (workRight - workLeft) / 3);
  return {leftX: workLeft, width: workRight - workLeft, topY: workTop + margin,
    bottomY: workBottom - margin, ballMargin: margin};
}

export function desktopYarnPursuit(interest) {
  return interest < 0.40 ? 0 : 0.72 + 0.28 * smoothstep(0.40, 0.85, interest);
}

export function createDesktopYarnPlay(random = Math.random) {
  return createYarnPlay(random, {
    interestDriven: true,
    aerial: {
      canStart(pet, range, angle, speed) {
        if (!pet.running || pet.aerial_clear === false || pet.ball_interest < 0.50 || angle >= 0.74) return false;
        const reach = range / pet.scale;
        return pet.is_duck ? reach >= 92 && reach <= 295 && speed <= 340 * pet.scale :
          reach >= 68 && reach <= 265 && speed <= 450 * pet.scale;
      },
      flight: {duration: flightDuration, impact: flightImpact, reach: 65, strength: 1.30}
    }
  });
}

export function moveDesktopYarnAerial(animal, job, actor, toy, scale, dt, bounds) {
  if (animal.species !== '鸭') {
    moveYarnPounce(job, actor, toy, scale, dt, bounds);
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

export function desktopYarnPose(animal, pose, job, strike) {
  if (animal.species !== '鸭' || job?.phase !== 'pounce') return yarnPlayPose(animal, pose, job, strike);
  const progress = clamp(job.elapsed / flightDuration);
  const blend = smoothstep(0, 0.10, progress) * (1 - smoothstep(0.88, 1, progress));
  return animal.pose.lerp(pose, animal.sample('fly', progress, pose.root.yaw), blend);
}

import {clamp, mix, smoothstep, wrapAngle} from '../../engine/math.js';
import {aimTongue} from '../../animals/frog/tongue.js';
import {antics} from './journal.js';

const {sin, cos, PI, hypot} = Math;
const riding = id => id === 'catBalance' || id === 'duckBalance' || id === 'hamsterWheel';

export function ballAccident(pet, pouncing, missed) {
  if (pouncing && ['猫','鸭'].includes(pet.species)) {
    if (missed) return 'skid';
    return pet.species === '猫' ? 'catBalance' : 'duckBalance';
  }
  if (missed) return null;
  if (pet.species === '青蛙') return 'stickyBall';
  if (!pouncing && pet.species === '仓鼠') return 'hamsterWheel';
  return null;
}

export function startStunt(id, pet, toy, land, journal) {
  if (!id || !journal) return null;
  const {x,y,yaw,scale} = pet;
  const angle = id === 'stickyBall' ? Math.atan2(toy.x - x, toy.y - y) : yaw;
  // Stepping forward rolls the ball backwards under the feet.
  const travel = riding(id) ? -112 : id === 'skid' ? 48 : 66;
  const origin = id === 'skid' ? pet : toy;
  const endX = origin.x + travel * sin(angle) * scale, endY = origin.y + travel * cos(angle) * scale;
  const end = land(endX, endY);
  if (hypot(end.x - endX, end.y - endY) > 5 * scale) return null;
  const ticket = journal.begin(id, [pet]);
  if (!ticket) return null;
  const fields = {phase:'stunt', antic_id:id, start_x:x, start_y:y, antic_angle:angle, elapsed:0};
  if (id !== 'skid') {
    const speed = (riding(id) ? -42 : 140) * scale;
    toy.vx = sin(angle) * speed;
    toy.vy = cos(angle) * speed;
  }
  return {ticket, fields};
}

export function driveStunt(job, toy, scale, elapsed) {
  const {antic_id:id, antic_angle:angle} = job;
  if (riding(id)) {
    const duration = antics[id].duration;
    if (elapsed < duration - 0.38) {
      const speed = -scale * (42 + 38 * smoothstep(0.16,0.7,elapsed));
      toy.vx = speed * sin(angle);
      toy.vy = speed * cos(angle);
    }
  } else if (id === 'stickyBall' && elapsed < 0.61) {
    // Elastic resistance turns the ball back, then normal drag takes over.
    const speed = scale * mix(140, -88, smoothstep(0.06,0.60,elapsed));
    toy.vx = speed * sin(angle);
    toy.vy = speed * cos(angle);
  }
}

export function moveStunt(job, actor, toy, scale, bounds) {
  if (job?.phase !== 'stunt') return;
  const {elapsed:t, antic_id:id, antic_angle:a, start_x:x, start_y:y} = job;
  const duration = antics[id].duration;
  const mount = smoothstep(0,0.25,t);
  const step = id === 'skid' ? 46 * (1 - (1 - clamp(t / 0.56)) ** 3) :
    id === 'stickyBall' ? 36 * smoothstep(0.03,0.40,t) - 15 * smoothstep(0.52,0.84,t) :
    56 * smoothstep(duration - 0.38,duration - 0.04,t);
  const dx = riding(id) ? mix(x,toy.x,mount) : x;
  const dy = riding(id) ? mix(y,toy.y,mount) : y;
  Object.assign(actor, bounds(dx + scale * sin(a) * step,dy + scale * cos(a) * step));
  actor.yaw += wrapAngle(a - actor.yaw) * mount;
  actor.speed = actor.turnRate = 0;
}

export function stuntPose(animal, pose, job, actor, toy, scale, radius = 20.5 * Math.min(1.08 / scale,0.86)) {
  if (job?.phase !== 'stunt') return pose;
  const {elapsed:t, antic_id:id} = job;
  const d = antics[id].duration;
  const weight = smoothstep(0,0.14,t) * (1 - smoothstep(d - 0.22,d,t));
  if (riding(id)) {
    const run = animal.sample('run', (t * (id === 'hamsterWheel' ? 4.6 : 3.3)) % 1, actor.yaw);
    const wobble = sin(12*t) * (0.16 + 0.1 * cos(5*t));
    const down = smoothstep(d - 0.38,d - 0.04,t);
    run.root.y += (radius + 1.5) * (1 - down) + 10 * sin(PI * down);
    run.root.roll += wobble;
    run.head.roll -= wobble * 0.8;
    if (id === 'catBalance') {
      run.tail.side -= wobble * 3.6;
      run.tail.lift += 0.3;
    } else if (id === 'duckBalance') {
      run.leftWing.roll = 0.22 + 0.9 * sin(t*26) - wobble;
      run.rightWing.roll = -run.leftWing.roll - 2*wobble;
    }
    pose = animal.pose.lerp(pose, run, weight * smoothstep(0,0.21,t));
  } else if (id === 'stickyBall') {
    pose.tongue.extend = 1 - smoothstep(0.5,0.72,t);
    pose.tongue.grip = 0;
    pose.face.open = 0.68 * pose.tongue.extend;
    pose.face.puff = 0.72 * weight * smoothstep(0.46,0.78,t);
    pose.root.pitch += 0.26 * sin(8*t) * weight;
    pose.root.y += 10 * sin(PI * smoothstep(0.5,0.85,t));
    aimTongue(pose,actor,toy,scale);
  } else {
    pose.root.pitch -= 0.29 * weight;
    pose.root.roll += 0.13 * sin(t*15) * weight;
    pose.head.pitch += 0.42 * weight;
    if (pose.legFL) {
      pose.legFL.z += 11 * weight;
      pose.legFR.z += 11 * weight;
    } else {
      pose.leftWing.roll += 1.5 * weight;
      pose.rightWing.roll -= 1.5 * weight;
    }
  }
  pose.fx.sweat = weight * (1 - smoothstep(0.5,1.2,t));
  pose.fx.sweatTime = t;
  return pose;
}

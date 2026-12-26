import {createPlayer} from '../../engine/runtime.js';
import {steer} from '../../engine/motion.js';
import {DEG, clamp, follow, frac, mix, smoothstep, wrapAngle} from '../../engine/math.js';
import {advanceFlight, travelTarget} from './flight.js';
import {hitBall} from '../../toys/ball.js';

const motion = {
  maxTurn: 430 * DEG, walk: 85, run: 370, accelerate: 900, brake: 1200, decelerate: 1300,
  near: 78, far: 170
};
const dash = {...motion, near: 10, far: 74};
const gaits = ['walk', 'jog', 'run'];

export function createDuckBehavior(animal, world, random) {
  let flyOnNextChance = true;
  let phase = 0, gait = 0, lastHit = -1, nextFlight = 0, gaze = 0;
  const strides = gaits.map(name => animal.clips[name]);
  const player = createPlayer(animal, {
    sampleLive(name) {
      if (animal.clips[name].sync === 'gait') {
        const i = gait < 1 ? 0 : 1;
        return animal.pose.lerp(strides[i].pose(phase), strides[i + 1].pose(phase), gait - i);
      }
    },
    onEnd(name) {
      if (name === 'fly') {
        gait = 0;
        if (actor.mode === 'fly') world.pointer = null;
        if (actor.mode === 'tennis') lastHit = world.simTime;
      }
      if (actor.mode !== 'tennis') actor.mode = 'follow';
      actor.restTime = 0;
    }
  });
  const actor = Object.assign(player.state, {
    x: 0, y: 0, yaw: 0, turnRate: 0, speed: 0, restTime: 0, following: false, mode: 'follow'
  });

  function selectMode(mode) {
    if (mode === 'fly' && actor.mode === 'fly') return;
    if (actor.mode === 'run' || actor.mode === 'fly') world.pointer = null;
    actor.mode = mode;
    actor.restTime = 0;
    actor.following = false;
    if (mode === 'run' || mode === 'fly') {
      world.pointer = travelTarget(actor, world);
      if (mode === 'fly') takeOff();
      else if (!gaits.includes(actor.clip)) player.play('idle');
      return;
    }
    if (mode === 'tennis') {
      if (Math.abs(world.toy.vx) < 20) world.toy.vx = world.toy.x > actor.x ? -75 : 75;
      player.play('idle');
    } else player.play(mode === 'follow' ? 'idle' : mode);
  }

  function takeOff() {
    actor.speed = actor.turnRate = 0;
    actor.following = false;
    if (actor.mode === 'fly') nextFlight = world.simTime + 2.8;
    player.play('fly', 0.1);
  }

  function point(x, y) {
    if (actor.mode === 'sleep' && actor.clipTime > 1.2) selectMode('follow');
    if (actor.mode !== 'follow') return;
    world.pointer = world.bounds(x, y + 14 * world.scale);
    actor.restTime = 0;
  }

  function update(dt) {
    const {toy, scale, simTime, speedFactor, bounds} = world;
    const previous = actor.clipTime;
    player.advance(dt);
    if (actor.clip === 'fly') {
      advanceFlight(animal, actor, world, previous, dt, random);
      return;
    }
    const playing = actor.mode === 'tennis', running = actor.mode === 'run';
    const target = playing ? {x: toy.x, y: toy.y + 17 * scale} : world.pointer;
    const dx = target ? target.x - actor.x : 0;
    const dy = target ? target.y - actor.y : 0;
    const dist = Math.hypot(dx, dy);
    const heading = dist > 1 ? Math.atan2(dx, dy) : actor.yaw;
    const stopDist = (running ? 6 : playing ? 33 : 42) * scale;
    const active = running || playing || actor.mode === 'follow';
    const peck = actor.clip === 'peck';

    if (!active || peck || dist <= stopDist) actor.following = false;
    else if (dist > stopDist + 13 * scale) actor.following = true;
    if (running && !actor.following && actor.speed === 0) {
      selectMode('follow');
      return;
    }
    const x = actor.x, y = actor.y;
    const {maxWalk} = steer(actor, dt, running ? dash : motion, {
      heading, dist, stopDist, canMove: active && !peck, aim: playing && dist > 10,
      scale, speedFactor, bounds
    });
    if (!active) return;
    const error = wrapAngle(heading - actor.yaw);
    gaze = mix(gaze, clamp(error, -0.56, 0.56), follow(9, dt));
    if (playing && world.dragId === null) {
      if (peck) {
        const impact = animal.clips.peck.duration * 0.48;
        if (previous < impact && actor.clipTime >= impact && dist < 70 * scale) {
          hitBall(toy, world, actor, 0.62 + random() * 0.27, random);
        }
      } else if (dist > 95 * scale && dist < 195 * scale && Math.abs(error) < 0.48 &&
                 simTime >= nextFlight && Math.hypot(toy.vx, toy.vy) < 380 * scale) {
        // Consume even a skipped chance so the next frame cannot retry it.
        nextFlight = simTime + 2.8;
        const fly = flyOnNextChance;
        flyOnNextChance = !flyOnNextChance;
        if (fly) {
          takeOff();
          return;
        }
      } else if (dist < 49 * scale && (Math.abs(error) < 0.75 || dist < 12) && simTime - lastHit > 0.7) {
        lastHit = simTime;
        actor.speed = 0;
        player.play('peck', 0.09);
        return;
      }
    }
    if (peck) return;
    const speed = actor.speed / maxWalk;
    const desired = smoothstep(0.88, 1.55, speed) + smoothstep(1.55, 2.52, speed);
    gait = mix(gait, desired, follow(14, dt));
    const i = gait < 1 ? 0 : 1;
    const length = mix(strides[i].stride, strides[i + 1].stride, gait - i);
    phase = frac(phase + Math.hypot(actor.x - x, actor.y - y) / (scale * length));
    if (actor.speed > 5 * scale) {
      actor.restTime = 0;
      player.play(gaits[Math.round(gait)], 0.14);
    } else {
      actor.restTime += dt;
      const t = actor.restTime;
      const rest = t > 24 ? 'sleep' : t > 9 ? 'sit' : t > 5 && t < 6.85 ? 'wag' : 'idle';
      player.play(playing ? 'idle' : rest, 0.26);
    }
  }

  function evaluate() {
    const pose = player.current();
    pose.root.yaw = wrapAngle(pose.root.yaw + actor.yaw);
    if (actor.clip === 'idle' || gaits.includes(actor.clip)) pose.head.yaw += gaze;
    return pose;
  }

  return {actor, selectMode, update, evaluate, point, resetFeet: () => player.feet.reset()};
}

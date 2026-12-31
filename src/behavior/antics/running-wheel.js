import {RUN_STRIDE} from '../../animals/hamster/clips.js';
import {hamsterBodyScale} from '../../animals/body-scale.js';
import {clamp, frac, mix, smoothstep, wrapAngle} from '../../engine/math.js';

export const wheelRadius = 58;
export const wheelTread = 17;
export const wheelDuration = 7;
const runStart = 0.55;
const brakeAt = 5.15;
const rampTime = 0.85;
const cyclesPerSecond = 1.8;

export function wheelDrive(u) {
  const up = clamp((u - runStart) / rampTime);
  const steady = clamp(u - runStart - rampTime, 0, brakeAt - runStart - rampTime);
  const down = clamp((u - brakeAt) / rampTime);
  const cycles = cyclesPerSecond * (rampTime * up * up / 2 + steady +
    rampTime * (down - down * down / 2));
  const speed = up * (1 - down);
  return {cycles,speed,light:smoothstep(0.1,0.85,speed)};
}

export function wheelMotion(station, u, r) {
  const {x,y,side,wheelRatio} = station;
  const entry = smoothstep(0,runStart,u);
  const out = smoothstep(6,wheelDuration,u);
  const inside = entry * (1 - out);
  const {cycles,speed} = wheelDrive(u);
  const direction = -side;
  const heading = direction * Math.PI / 2;
  const onTread = u >= runStart && u <= 6;
  r.x = x;
  r.y = mix(station.targetY,y,inside);
  r.yaw += wrapAngle(heading - r.yaw) * entry;
  r.yaw += wrapAngle(-r.yaw) * out;
  r.lift = wheelTread / (wheelRatio * hamsterBodyScale) * inside;
  r.clip = onTread ? 'run' : 'walk';
  r.q = onTread ? frac(cycles) : frac((entry + out) * 1.3);
  r.weight = onTread ? smoothstep(0,0.72,speed) : 0.7 * Math.sin(Math.PI * inside);
  r.wheelTread = inside;
  r.wheelRatio = wheelRatio;
}

export function applyWheelTread(pose, r) {
  if (!r.wheelTread) return;
  const ratio = r.wheelRatio * hamsterBodyScale;
  for (const key of ['leftHand','rightHand','leftFoot','rightFoot']) {
    const paw = pose[key];
    const x = clamp(paw.z * ratio, -wheelRadius, wheelRadius);
    paw.y += (wheelRadius - Math.sqrt(wheelRadius ** 2 - x ** 2)) * r.wheelTread / ratio;
  }
}

export function wheelAngle(u, station) {
  return -(station?.side ?? -1) * wheelDrive(u).cycles * RUN_STRIDE *
    hamsterBodyScale * (station?.wheelRatio ?? 1) / wheelRadius;
}

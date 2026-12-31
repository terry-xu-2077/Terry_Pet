import {rollFrame,fold} from '../roll.js';
import {duckPose, sides, wings} from './pose.js';
import {stride, run, fly, RUN_STRIDE} from './locomotion.js';
import {sinC, cosC, bump, TAU, smoothstep, frac} from '../../engine/math.js';

function idle(q) {
  const p = duckPose.rest();
  p.body.y += 0.65 * sinC(q);
  p.body.roll = 0.035 * sinC(q);
  p.head.pitch = 0.08 * cosC(q);
  p.head.yaw = 0.15 * sinC(q);
  p.face.blink = bump(q, 0.71, 0.035);
  wings(p, -1.1 + 0.08 * cosC(q));
  return p;
}

function roll(q,direction) {
  const p=idle(q),u=rollFrame(p.root,q,direction,26);
  fold(p.body,{y:23,z:-2,roll:0,pitch:.12},u);
  fold(p.head,{y:7,z:9,pitch:1.12,yaw:0},u);
  p.face.blink+=u*(1-p.face.blink);
  p.tail.pitch=-1.4*u;
  p.feet.tucked=u;
  for(const [side,sign] of sides){
    fold(p[side+'Foot'],{x:sign*7,y:11,z:4,pitch:-.45},u);
    fold(p[side+'Wing'],{x:sign*12,y:6,z:-1,roll:-sign*1.28,yaw:sign*.52},u);
  }
  return p;
}

function flap(q) {
  const p = idle(q);
  wings(p, 0.95 * sinC(q));
  p.body.y += 1.6 * cosC(q);
  return p;
}

function dance(q) {
  const p = stride(q, false, true);
  p.body.yaw = sinC(q) * 0.55;
  p.head.yaw = -p.body.yaw * 0.72;
  p.head.roll += sinC(q) * 0.16;
  p.face.open = 0.65 * bump(q, 0.78, 0.16);
  p.leftWing.roll = -0.2 + 0.9 * sinC(q);
  p.rightWing.roll = 0.2 + 0.9 * sinC(q);
  return p;
}

function spin(q) {
  const p = stride(frac(q * 3), false, true);
  p.root.yaw = TAU * smoothstep(0.08, 0.93, q);
  p.head.yaw = 0.54 * sinC(q);
  p.tail.yaw = -0.48 * sinC(3 * q);
  return p;
}

function jump(q) {
  const p = duckPose.rest();
  const dip = bump(q, 0.17, 0.17) + 0.8 * bump(q, 0.81, 0.15);
  const t = Math.max(0, Math.min(1, (q - 0.24) / 0.5));
  const air = 4 * t * (1 - t);
  p.root.y = 32 * air;
  p.body.y -= 6.5 * dip;
  p.head.pitch = 0.24 * dip - 0.17 * air;
  p.face.open = air;
  wings(p, -1.1 + 2.22 * bump(q, 0.44, 0.38));
  for (const [side, sign] of sides) {
    p[side + 'Foot'].z += air * (12 * sign + 6);
    p[side + 'Foot'].pitch = -air * 0.48 * sign;
  }
  return p;
}

function wag(q) {
  const p = idle(q);
  p.body.yaw = 0.35 * sinC(3 * q);
  p.tail.yaw = 0.86 * sinC(3 * q - 0.09);
  p.head.yaw = -p.body.yaw + 0.86 * sinC(q);
  p.tail.pitch = 0.18 + 0.15 * cosC(6 * q);
  return p;
}

function quack(q) {
  const p = idle(q);
  const call = bump(q, 0.28, 0.2) + 0.8 * bump(q, 0.61, 0.16);
  p.face.open = call;
  p.head.pitch -= 0.29 * call;
  p.head.y += 3 * call;
  wings(p, -1.05 + call * 0.6);
  p.fx.quack = call;
  p.fx.phase = q;
  return p;
}

function peck(q) {
  const p = duckPose.rest();
  const lean = bump(q, 0.48, 0.42);
  p.head.pitch = 0.68 * lean;
  p.head.z += 18 * lean;
  p.head.y -= 14 * lean;
  p.body.pitch = 0.35 * lean;
  p.body.y -= 2 * lean;
  p.tail.pitch = lean * 0.32;
  wings(p, -1.1 + 0.76 * lean);
  return p;
}

function swim(q) {
  const p = idle(q);
  p.water.amount = 1;
  p.water.wave = sinC(q);
  p.body.y = 9 + 1.3 * sinC(2 * q);
  p.body.roll = 0.09 * sinC(q);
  p.head.z += 3 + 1.4 * cosC(2 * q);
  p.leftFoot.z = -6 + 11 * sinC(q);
  p.rightFoot.z = -6 - 11 * sinC(q);
  p.tail.pitch = 0.18;
  wings(p, -0.66 + 0.14 * sinC(2 * q));
  return p;
}

function sit(q, sleeping = false) {
  const p = duckPose.rest();
  p.body.y = 14.8;
  p.feet.tucked = 1;
  for (const [side, sign] of sides) {
    Object.assign(p[side + 'Foot'], {x: sign * 6.2, y: 0.1, z: 2.8});
    Object.assign(p[side + 'Wing'], {x: sign * 11.5, y: 9});
  }
  p.head.yaw = 0.15 * sinC(q);
  p.head.pitch = 0.08 * cosC(q);
  p.face.blink = bump(q, 0.71, 0.035);
  p.head.y -= sleeping ? 7 : 2;
  if (sleeping) {
    p.face.blink = 1;
    p.head.yaw = 0.82;
    p.head.roll = -0.32;
    p.head.pitch = 0.34 + 0.04 * sinC(q);
    p.fx.zzz = 1;
    p.fx.phase = q;
  }
  wings(p, -1.22);
  return p;
}

function eat(q) {
  const p = duckPose.rest();
  const dip = 0.72 + 0.28 * sinC(q * 2);
  p.head.pitch = 0.62 * dip;
  p.head.z += 15.5 * dip;
  p.head.y -= 13 * dip;
  p.body.pitch = 0.28 * dip;
  p.tail.pitch = 0.16 * dip + 0.05 * sinC(q * 2);
  wings(p, -0.78 + 0.14 * dip);
  return p;
}

function beg(q) {
  const p = duckPose.rest();
  const hop = Math.max(0, sinC(q * 2));
  p.body.y += 2.2 + 2.4 * hop;
  p.body.pitch = -0.18 - 0.05 * hop;
  p.head.y += 4.2 + 2.0 * hop;
  p.head.pitch = -0.34 - 0.08 * hop;
  p.head.roll = 0.09 * sinC(q);
  p.tail.pitch = 0.14 + 0.10 * sinC(q * 3);
  p.face.open = 0.36 * (0.5 + 0.5 * sinC(q * 3));
  wings(p, -0.44 + 0.34 * sinC(q * 4));
  return p;
}

const drink = eat;

const loop = (label, duration, frames, pose) => ({label, duration, frames, loop: true, pose});
const once = (label, duration, frames, pose) => ({label, duration, frames, loop: false, next: 'idle', pose});

export const duckClips = {
  idle: loop('待机', 2.4, 32, idle),
  walk: {...loop('走路', 0.82, 24, stride), stride: 29, sync: 'gait'},
  jog: {...loop('小跑', 0.48, 20, q => stride(q, true)), stride: 54, sync: 'gait'},
  run: {...loop('大步奔跑', 0.39, 24, run), stride: RUN_STRIDE, sync: 'gait'},
  roll: once('后滚',.96,36,q=>roll(q,-1)),
  rollForward: once('前滚',.96,36,q=>roll(q,1)),
  fly: once('飞行', 1.24, 48, fly),
  flap: loop('拍翅', 0.62, 24, flap),
  march: loop('高抬腿', 1.1, 32, q => stride(q, false, true)),
  dance: loop('摇摆舞', 1.22, 36, dance),
  spin: loop('踏步转圈', 2.48, 60, spin),
  jump: once('展翅跳', 1.12, 36, jump),
  wag: loop('扭尾巴', 1.85, 42, wag),
  quack: once('嘎嘎叫', 1.18, 32, quack),
  peck: once('低头啄', 0.57, 20, peck),
  swim: loop('划水', 1.6, 36, swim),
  sit: loop('蹲坐', 2.7, 32, sit),
  sleep: loop('打盹', 3.4, 36, q => sit(q, true)),
  drink: loop('喝水', 1.85, 32, drink),
  eat: loop('吃粮', 1.15, 24, eat),
  beg: loop('讨食', 1.65, 32, beg)
};

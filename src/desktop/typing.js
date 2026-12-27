import {IDLE_0} from '../animals/cat/locomotion.js';
import {TAIL_BONES} from '../animals/cat/skeleton.js';
import {CAM_AXES, DEG, mix, smoothstep, TAU, turnAxes} from '../engine/math.js';

const keyboardDepth = 26;
const keyHeight = 3;
const leftKey = 8;
const rightKey = 3;
const keySpacing = 3.35;
const keyX = index => (index - 5.5) * keySpacing;

export function withinDesktopTypingRange(actor, point, displayScale) {
  return Math.hypot(actor.x - point.x, actor.y - point.y) <= 500 * displayScale;
}

export const typingTailSide = yaw => Math.sin(2 * yaw) > 0.12 ? 1 : -1;

export function desktopTypingPose(animal, yaw, beat, time = 0, tailSide = typingTailSide(yaw)) {
  const phase = beat % 1;
  if (animal.species === '鸭') {
    const pose = animal.sample('sit', (time % 7) / 7, yaw);
    const peck = animal.sample('peck', phase);
    const rest = animal.pose.rest();
    pose.head.y += (peck.head.y - rest.head.y) * 0.76;
    pose.head.z += (peck.head.z - rest.head.z) * 0.67;
    pose.head.pitch = peck.head.pitch;
    pose.head.yaw = 0;
    wagDesktopTail(animal, pose, time, 1, 1.55);
    return pose;
  }
  const pose = animal.sample('sit', (time % 7) / 7, yaw);
  const left = Math.floor(beat) % 2 === 0;
  const paw = animal.sample(left ? 'pawLeft' : 'pawRight', phase, yaw);
  const leg = left ? 'legFL' : 'legFR';
  const sway = Math.sin(beat * TAU / 2);

  // Keep the seated hind feet planted and retarget the standing strike above the keys.
  Object.assign(pose.legFL, {x: keyX(leftKey), y: keyHeight, z: keyboardDepth - 6.8});
  Object.assign(pose.legFR, {x: keyX(rightKey), y: keyHeight, z: keyboardDepth - 6.8});
  pose[leg].x += (paw[leg].x - IDLE_0[leg].x) * 0.18;
  pose[leg].y += paw[leg].y * 0.22;
  pose[leg].z += (paw[leg].z - IDLE_0[leg].z) * 0.36;
  pose[leg].curl = paw[leg].curl * 0.75;

  pose.chest.x += (paw.chest.x - IDLE_0.chest.x) * 0.55;
  pose.chest.y += -6 + (paw.chest.y - IDLE_0.chest.y) * 0.40;
  pose.chest.z += 3.5 + (paw.chest.z - IDLE_0.chest.z) * 0.45;
  pose.chest.roll += paw.chest.roll * 0.55 - sway * 2 * DEG;
  pose.head.x += (paw.head.x - IDLE_0.head.x) * 0.36;
  pose.head.y += -12 + (paw.head.y - IDLE_0.head.y) * 0.32;
  pose.head.z += 7 + (paw.head.z - IDLE_0.head.z) * 0.34;
  pose.head.pitch += 20 * DEG + paw.head.pitch * 0.58;
  pose.head.yaw += sway * 4 * DEG;
  pose.head.roll += paw.head.roll * 0.43;
  pose.eyes.lookY = -0.45;
  for (const ear of ['earL', 'earR']) {
    pose[ear].pitch += paw[ear].pitch * 0.38;
    pose[ear].splay += paw[ear].splay * 0.38;
  }
  wagDesktopTail(animal, pose, time, 1, 0.81, tailSide);
  return pose;
}

export function wagDesktopTail(animal, pose, time, amount, rate, side = typingTailSide(pose.root.yaw)) {
  const phase = time * TAU * rate;
  if (animal.species === '鸭') {
    pose.tail.yaw = mix(pose.tail.yaw, 0.43 * Math.sin(phase), amount);
    return;
  }
  const tail = pose.tail;
  const shape = {
    side: side * (33 + 24 * Math.sin(phase)) * DEG,
    lift: 19 * DEG,
    curlUp: 5 * DEG,
    curlSide: 0,
    tipUp: (60 + 9 * Math.sin(phase - 0.6)) * DEG,
    sHook: (127 + 10 * Math.sin(phase - 1.1)) * DEG,
    wave: 0,
    ground: 0,
    steady: 1,
    rearward: 1
  };
  for (const [key, value] of Object.entries(shape)) tail[key] = mix(tail[key], value, amount);
  tail.flexUp = Array.from({length: TAIL_BONES}, (_, bone) => (tail.flexUp?.[bone] ?? 0) * (1 - amount));
  tail.flexSide = Array.from({length: TAIL_BONES}, (_, bone) => {
    const along = bone / (TAIL_BONES - 1);
    const bend = (22 * Math.cos(along * Math.PI) + 10 * Math.sin(phase - along * 3.4)) * DEG;
    return mix(tail.flexSide?.[bone] ?? 0, -side * bend, amount);
  });
}

export function drawDesktopKeyboard(ctx, x, y, yaw, scale, beat, species, opacity = 1) {
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const cat = species === '猫';
  const depth = cat ? keyboardDepth : 34;
  const {side, nose, up} = turnAxes(CAM_AXES, yaw, 0, 0);
  const screen = (u, v, height) => [side.x * u + nose.x * (v + depth) + up.x * height,
    side.y * u + nose.y * (v + depth) + up.y * height];

  function prism(left, back, width, length, bottom, top, color, rim, radius) {
    const right = left + width, front = back + length;
    const edgeX = side.z >= 0 ? right : left;
    const edgeZ = nose.z >= 0 ? front : back;
    const face = (u1, v1, u2, v2, fill) => {
      ctx.beginPath();
      ctx.moveTo(...screen(u1, v1, bottom));
      ctx.lineTo(...screen(u2, v2, bottom));
      ctx.lineTo(...screen(u2, v2, top));
      ctx.lineTo(...screen(u1, v1, top));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    face(edgeX, back, edgeX, front, rim);
    face(left, edgeZ, right, edgeZ, rim);
    ctx.save();
    ctx.transform(side.x, side.y, nose.x, nose.y, ...screen(0, 0, top));
    ctx.beginPath();
    ctx.roundRect(left, back, width, length, radius);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  prism(-22, -11.5, 44, 23, -1.5, 1.8, '#dededb', '#9b9b96', 1.9);
  const phase = beat % 1;
  const press = smoothstep(0.35, 0.40, phase) * (1 - smoothstep(0.52, 0.68, phase));
  const pressed = cat ? (Math.floor(beat) % 2 === 0 ? leftKey : rightKey) : 5;
  const keys = [];
  for (let row = 0; row < 3; row++) {
    for (let key = 0; key < 12; key++) {
      keys.push({u: keyX(key) - 1.43, v: (row - 2) * 4.1 - 1.45, width: 2.86,
        down: key === pressed && row === 2 ? press : 0,
        color: key === 0 || key === 11 || row === 0 ? '#eaeae6' : '#faf9f5'});
    }
  }
  keys.push({u: -9.5, v: 4, width: 19, down: 0, color: '#fbfaf7'});
  for (const u of [-19.9, -15.8, 11.8, 16]) {
    keys.push({u, v: 4, width: 3.6, down: 0, color: '#eaeae6'});
  }
  keys.sort((a, b) => (a.u - b.u) * side.z + (a.v - b.v) * nose.z);
  for (const {u, v, width, down, color} of keys) {
    prism(u, v, width, 3, 1.8, keyHeight - down * 0.9,
      down > 0.35 ? '#cbcdca' : color, '#b7b7b2', 0.42);
  }
  ctx.restore();
}

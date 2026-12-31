import {canine} from '../animals/companions/locomotion.js';
import {isBird} from '../animals/companions/birds.js';
import {IDLE_0} from '../animals/cat/locomotion.js';
import {TAIL_BONES} from '../animals/cat/skeleton.js';
import {CAM_AXES, DEG, invAxes, sub3, V3, mix, smoothstep, TAU, turnAxes} from '../engine/math.js';

const keyboardDepth = 26;
const keyHeight = 3;
const leftKey = 8;
const rightKey = 3;
const keySpacing = 3.35;
const keyX = index => (index - 5.5) * keySpacing;
const keyPress = phase => smoothstep(0.35,0.40,phase)*(1-smoothstep(0.52,0.68,phase));
const beakKey = new Set(['鸭','小鸡','玄凤鹦鹉']);
const keyWatchers = new Set(['小羊','螃蟹','蜗牛','蜜蜂','乌龟','守宫','变色龙','玉米蛇']);

export function withinDesktopTypingRange(actor, point, displayScale) {
  return Math.hypot(actor.x - point.x, actor.y - point.y) <= 500 * displayScale;
}

export const typingTailSide = yaw => Math.sin(2 * yaw) > 0.12 ? 1 : -1;

export function desktopTypingPose(animal, yaw, beat, time = 0, tailSide = typingTailSide(yaw)) {
  const phase = beat % 1;
  if (animal.id==='dino') {
    const pose=animal.sample('sit',(time%3.8)/3.8,yaw);
    const left=Math.floor(beat)%2===0;
    const press=smoothstep(0.1,0.4,phase)*(1-smoothstep(0.52,0.88,phase));
    pose.fx.lap=1;
    pose.legFL.x=keyX(leftKey);
    pose.legFR.x=keyX(rightKey);
    pose.legFL.z=pose.legFR.z=keyboardDepth;
    pose.legFL.y=left?press:0;
    pose.legFR.y=left?0:press;
    pose.head.pitch=0.21+0.045*press;
    pose.eyes.lookY=-0.65;
    return pose;
  }
  if (animal.gaitPose) {
    const left=Math.floor(beat)%2===0;
    const press=keyPress(phase);
    const pose=animal.sample('sit',(time%3)/3,yaw);
    pose.eyes.lookY=-.65;
    if (canine[animal.id]||animal.id==='rabbit'||animal.id==='raccoon') {
      const held=left?'legFL':'legFR',idle=left?'legFR':'legFL';
      const [height,length]=canine[animal.id]??[1,1];
      pose.chest.y-=5+1.5*(1-height);
      pose.chest.z+=3.5;
      pose.head.y-=10;pose.head.z+=4;pose.head.pitch=.29;
      pose.chest.x+=left?-2:2;
      Object.assign(pose[held],{x:keyX(left?leftKey:rightKey),
        y:5.4-3.6*press,z:keyboardDepth-1-15.5*(length-1),curl:.12*(1-press)});
      pose[idle].z=Math.min(pose[idle].z,keyboardDepth-11-15.5*(length-1));
      return pose;
    }
    if (isBird(animal.id)) {
      const chick=animal.id==='chick',tilt=.24+1.01*press;
      pose.head.yaw=0;pose.head.roll=0;pose.head.pitch=tilt;
      // Align the beak with the center key at the deepest part of the peck.
      const rig=animal.solve(pose);
      const axes=turnAxes(CAM_AXES,yaw,0,0);
      const bill=invAxes(axes,sub3(rig.joints.bill,rig.joints.root));
      const goal=V3(keyX(5),4+13*(1-press),keyboardDepth);
      pose.head.x+=goal.x-bill.x;
      pose.head.y+=(goal.y-bill.y)/.65;
      pose.head.z+=(goal.z-bill.z)/.82;
      if(!chick)pose.earL.pitch=.69+.45*press;
      return pose;
    }
    // Species without a suitable pressing limb watch the keys from their own rest pose.
    const watch=animal.sample('loading',phase,yaw);
    watch.head.pitch+=.19;
    watch.eyes.lookY=-.68;
    return watch;
  }
  if (animal.species === '青蛙') {
    const pose = animal.sample('idle', (time % 3.1) / 3.1, yaw);
    const press = smoothstep(0.12, 0.42, phase) * (1 - smoothstep(0.52, 0.85, phase));
    const left = Math.floor(beat) % 2 === 0;
    pose.leftHand = {x:keyX(leftKey), y:5.5 - (left ? press * 3.5 : 0), z:32};
    pose.rightHand = {x:keyX(rightKey), y:5.5 - (left ? 0 : press * 3.5), z:32};
    pose.head.pitch += 0.18 + press * 0.08;
    pose.body.roll += Math.sin(beat * Math.PI) * 0.055;
    return pose;
  }
  if (animal.species === '仓鼠') {
    const pose = animal.sample('sit', (time % 2.8) / 2.8, yaw);
    const press = smoothstep(0.12, 0.42, phase) * (1 - smoothstep(0.52, 0.85, phase));
    const left = Math.floor(beat) % 2 === 0;
    pose.leftHand = {x:keyX(leftKey), y:6.0 - (left ? press * 3.2 : 0), z:28};
    pose.rightHand = {x:keyX(rightKey), y:6.0 - (left ? 0 : press * 3.2), z:28};
    pose.chest.z += 3.5;
    pose.chest.y -= 3.0;
    pose.chest.roll += Math.sin(beat * Math.PI) * 0.05;
    pose.head.z += 4.5;
    pose.head.y -= 3.5;
    pose.head.pitch += 0.24 + press * 0.07;
    return pose;
  }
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
  if (!pose.tail) return;
  const phase = time * TAU * rate;
  if (animal.species === '鸭') {
    pose.tail.yaw = mix(pose.tail.yaw, 0.43 * Math.sin(phase), amount);
    return;
  }
  if(animal.gaitPose) return;
  const tail = pose.tail;
  const chain = tailChain(animal, time, side * 24 * DEG * Math.sin(phase), -side * 24 * DEG * Math.sin(phase) * (TAU * rate) ** 2);
  const shape = {
    side: side * (33 + 24 * Math.sin(phase)) * DEG,
    lift: 19 * DEG,
    curlUp: 5 * DEG,
    curlSide: 0,
    tipUp: 22 * DEG,
    sHook: 52 * DEG,
    wave: 0,
    ground: 0,
    steady: 1,
    rearward: 1
  };
  for (const [key, value] of Object.entries(shape)) tail[key] = mix(tail[key], value, amount);
  tail.flexUp = Array.from({length: TAIL_BONES}, (_, bone) => mix(tail.flexUp?.[bone] ?? 0, chain.up[bone], amount));
  tail.flexSide = Array.from({length: TAIL_BONES}, (_, bone) => mix(tail.flexSide?.[bone] ?? 0, chain.side[bone], amount));
}

// Damped spring chain: base wag accelerations propagate down the tail so the tip lags and whips loosely.
const tailChains = new WeakMap();
function tailChain(animal, time, baseAngle, baseAccel) {
  let state = tailChains.get(animal);
  if (!state) {
    const zeros = () => new Array(TAIL_BONES).fill(0);
    state = {time, side: zeros(), sideVel: zeros(), up: zeros(), upVel: zeros()};
    tailChains.set(animal, state);
  }
  let dt = time - state.time;
  state.time = time;
  if (!(dt > 0) || dt > 0.1) dt = 0;
  const steps = Math.ceil(dt / (1 / 120));
  const h = steps ? dt / steps : 0;
  for (let s = 0; s < steps; s++) {
    for (let b = 0; b < TAIL_BONES; b++) {
      const along = b / (TAIL_BONES - 1);
      const k = 95 - 62 * along, c = 9.5 - 6.2 * along;
      const parent = b ? state.side[b - 1] : 0;
      const drive = -baseAccel * (0.05 + 0.11 * along);
      state.sideVel[b] += ((parent * 0.9 - state.side[b]) * k - state.sideVel[b] * c + drive * k * 0.08) * h;
      state.side[b] = Math.max(-0.5, Math.min(0.5, state.side[b] + state.sideVel[b] * h));
      const upParent = b ? state.up[b - 1] : 0;
      const upDrive = 0.42 * Math.abs(baseAccel) * 0.02 * (0.3 + along) + 0.05 * Math.sin(time * 2.4 + b * 0.9);
      state.upVel[b] += ((upParent * 0.9 + upDrive - state.up[b]) * k - state.upVel[b] * c) * h;
      state.up[b] = Math.max(-0.4, Math.min(0.4, state.up[b] + state.upVel[b] * h));
    }
  }
  return state;
}

export function drawDesktopKeyboard(ctx, x, y, yaw, scale, beat, species, opacity = 1, slide = 0) {
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const cat = !['青蛙','鸭','仓鼠'].includes(species);
  const depth = (cat ? keyboardDepth : 34) + slide;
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
  const press = keyWatchers.has(species)?0:keyPress(phase);
  const pressed = beakKey.has(species)?5:Math.floor(beat)%2===0?leftKey:rightKey;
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

import {lowestPoint} from './render/surface.js';
import { compileSkeleton } from './skeleton.js';
import { drawRig } from './render/draw.js';
import { createFootwork } from './footwork.js';
import { clamp, smoothstep, frac, wrapAngle } from './math.js';
const {min, floor} = Math;
const transitionDuration = 0.18;

// Definitions are shared. Playback clocks, transitions and feet are instance-local.
export function defineAnimal({id, label, pose, skeleton, clips, skin, initial = 'idle', bodyScale = 1, groundContact}) {
  if (!id || !Object.hasOwn(clips, initial)) throw Error('Missing initial clip: ' + id);
  const materialMethods = ['prepare', 'samePlushGroup', 'creaseWeight', 'castsCrease'];
  if (typeof skin?.build !== 'function' || materialMethods.some(key => typeof skin.material?.[key] !== 'function')) {
    throw Error('Incomplete skin: ' + id);
  }
  for (const [name, clip] of Object.entries(clips)) {
    if (typeof clip.loop !== 'boolean' || typeof clip.pose !== 'function' || !Number.isFinite(clip.duration) || clip.duration <= 0 ||
        !Number.isInteger(clip.frames) || clip.frames < 2 ||
        (clip.next && !Object.hasOwn(clips, clip.next))) throw Error('Invalid clip: ' + name);
  }
  const project = compileSkeleton(skeleton, pose.rest());
  const solve = groundContact ? p => {
    const rig=project(p);
    const weight=groundContact(p);
    if(!weight)return rig;
    const offset=lowestPoint(skin,rig)*weight;
    // Reproject once so the skeleton, accessories and rendered pose agree.
    return project({...p,root:{...p.root,y:p.root.y-offset}});
  } : project;
  const feet = skeleton.bones.filter(b => b.contact).map(b => b.contact);

  function sample(name, progress, yaw = 0) {
    if (!Object.hasOwn(clips, name)) throw Error('Unknown clip: ' + name);
    const p = clips[name].pose(clamp(progress));
    p.root.yaw = wrapAngle(p.root.yaw + yaw);
    return p;
  }

  function draw(ctx, x, y, scale, p, debug = false, decorate = null, gpuSamples = 0, outlineScale = 1) {
    return drawRig(ctx, x, y, scale, solve(p), decorate?.skin ?? skin, debug, decorate, gpuSamples, bodyScale, outlineScale);
  }

  return {id, label, pose, skeleton, clips, initial, feet, bodyScale, sample, solve, draw};
}

export function createPlayer(animal, {sampleLive, onEnd} = {}) {
  const {clips, initial} = animal;
  const feet = createFootwork(animal.feet);
  const state = {
    clip: initial, clipTime: 0, prevClip: initial, prevTime: 0, blend: 1, blendDur: 0
  };
  let outgoingPose;

  function play(name, duration = transitionDuration) {
    if (!Object.hasOwn(clips, name)) throw Error('Unknown clip: ' + name);
    if (name === state.clip) return;
    const old = clips[state.clip], next = clips[name];
    const synchronized = next.sync && next.sync === old.sync;
    outgoingPose = duration > 0 && state.blend < 1 ? current() : undefined;
    state.prevClip = state.clip;
    state.prevTime = state.clipTime;
    state.clip = name;
    state.clipTime = synchronized ? state.clipTime * next.duration / old.duration : 0;
    state.blend = duration > 0 ? 0 : 1;
    state.blendDur = duration;
    if (!synchronized) feet.reset();
  }

  function advance(dt) {
    if (!Number.isFinite(dt) || dt < 0) throw RangeError('Expected non-negative elapsed seconds');
    const clip = clips[state.clip];
    if (state.blend < 1) {
      state.prevTime += dt;
      state.blend = min(1, state.blend + dt / state.blendDur);
      if (state.blend === 1) outgoingPose = undefined;
    }
    state.clipTime += dt;
    if (!clip.loop && state.clipTime >= clip.duration) {
      const finished = state.clip;
      play(clip.next ?? initial, 0.16);
      onEnd?.(finished);
    }
  }

  function evaluate(name, time) {
    const def = clips[name];
    const q = def.loop ? frac(time / def.duration) : clamp(time / def.duration);
    return sampleLive?.(name, q) ?? animal.sample(name, q);
  }

  function current() {
    const p = evaluate(state.clip, state.clipTime);
    if (state.blend >= 1) return p;
    return animal.pose.lerp(outgoingPose ?? evaluate(state.prevClip, state.prevTime), p, smoothstep(0, 1, state.blend));
  }

  return {state, feet, play, advance, current};
}

// Blend the change a layer makes to the live pose, so an interrupted layer
// can fade out while the pet underneath keeps moving and turning.
export function createPoseLayer(duration = transitionDuration) {
  let poseOps, key, lastDelta, outgoing;
  let elapsed, weight = 0, fromWeight = 0;

  function apply(animal, base, dt, nextKey, sample) {
    if (poseOps !== animal.pose) {
      poseOps = animal.pose;
      reset();
    }
    if (key !== nextKey) {
      key = nextKey;
      outgoing = lastDelta;
      fromWeight = weight;
      elapsed = 0;
    }
    if (key == null && !outgoing) return base;
    elapsed = min(duration, elapsed + dt);
    const amount = smoothstep(0, duration, elapsed);
    const target = key == null ? base : sample(poseOps.clone(base));
    const result = amount === 1 ? target :
      poseOps.lerp(outgoing ? poseOps.offset(base, outgoing) : base, target, amount);
    if (amount === 1) outgoing = undefined;
    weight = fromWeight + ((key == null ? 0 : 1) - fromWeight) * amount;
    lastDelta = key == null && amount === 1 ? undefined : poseOps.difference(base, result);
    return result;
  }

  function reset() {
    key = null;
    outgoing = lastDelta = undefined;
    elapsed = duration;
    weight = fromWeight = 0;
  }

  return {apply, reset, get weight() { return weight; }};
}

export function frameProgress(clip, i) {
  return i / (clip.loop ? clip.frames : clip.frames - 1);
}

export function frameIndex(clip, progress) {
  return min(clip.frames - 1, floor(progress * (clip.loop ? clip.frames : clip.frames - 1) + 1e-8));
}

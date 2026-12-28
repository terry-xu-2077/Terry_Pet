import { compileSkeleton } from './skeleton.js';
import { drawRig } from './render/draw.js';
import { createFootwork } from './footwork.js';
import { clamp, smoothstep, frac, wrapAngle } from './math.js';
const {min, floor} = Math;

// Definitions are shared. Playback clocks, transitions and feet are instance-local.
export function defineAnimal({id, label, pose, skeleton, clips, skin, initial = 'idle'}) {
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
  const solve = compileSkeleton(skeleton, pose.rest());
  const feet = skeleton.bones.filter(b => b.contact).map(b => b.contact);

  function sample(name, progress, yaw = 0) {
    if (!Object.hasOwn(clips, name)) throw Error('Unknown clip: ' + name);
    const p = clips[name].pose(clamp(progress));
    p.root.yaw = wrapAngle(p.root.yaw + yaw);
    return p;
  }

  function draw(ctx, x, y, scale, p, debug = false, decorate = null, gpuSamples = 0) {
    return drawRig(ctx, x, y, scale, solve(p), decorate?.skin ?? skin, debug, decorate, gpuSamples);
  }

  return {id, label, pose, skeleton, clips, initial, feet, sample, solve, draw};
}

export function createPlayer(animal, {sampleLive, onEnd} = {}) {
  const {clips, initial} = animal;
  const feet = createFootwork(animal.feet);
  const state = {
    clip: initial, clipTime: 0, prevClip: initial, prevTime: 0, blend: 1, blendDur: 0
  };
  let outgoingPose;

  function play(name, duration = 0.18) {
    if (!Object.hasOwn(clips, name)) throw Error('Unknown clip: ' + name);
    if (name === state.clip) return;
    const old = clips[state.clip], next = clips[name];
    if (next.sync && next.sync === old.sync) {
      state.clipTime *= next.duration / old.duration;
      state.clip = name;
      return;
    }
    outgoingPose = duration > 0 && state.blend < 1 ? current() : undefined;
    state.prevClip = state.clip;
    state.prevTime = state.clipTime;
    state.clip = name;
    state.clipTime = 0;
    state.blend = duration > 0 ? 0 : 1;
    state.blendDur = duration;
    feet.reset();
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

export function frameProgress(clip, i) {
  return i / (clip.loop ? clip.frames : clip.frames - 1);
}

export function frameIndex(clip, progress) {
  return min(clip.frames - 1, floor(progress * (clip.loop ? clip.frames : clip.frames - 1) + 1e-8));
}

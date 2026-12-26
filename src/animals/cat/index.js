import {defineAnimal} from '../../engine/runtime.js';
import {felineSkeleton} from './skeleton.js';
import {drawGroundShadow, drawFX} from './effects.js';
import {fur} from './material.js';
import {buildCatSurface} from './geometry.js';
import {CLIPS} from './clips.js';
import {Pose} from './pose.js';
import {british, silver, ragdoll, ginger, tuxedo, golden, lihua} from './coats.js';
import {personalities} from './personality.js';

function cat(id, label, coat) {
  return Object.assign(defineAnimal({
    id, label, pose: Pose, skeleton: felineSkeleton, clips: CLIPS,
    skin: {
      build: (surface, rig) => buildCatSurface(surface, rig, coat),
      material: fur(coat), shadow: drawGroundShadow, effects: drawFX
    }
  }), {personality: personalities[id]});
}

export const siamese = cat('siamese', '暹罗猫');
export const cats = [
  siamese,
  cat('british', '英短蓝猫', british),
  cat('silver', '美短银虎斑', silver),
  cat('ragdoll', '布偶猫', ragdoll),
  cat('ginger', '田园橘白', ginger),
  cat('tuxedo', '奶牛猫', tuxedo),
  cat('golden', '金黄虎斑', golden),
  cat('lihua', '狸花猫', lihua)
];

import {defineAnimal} from '../../engine/runtime.js';
import {felineSkeleton, TAIL_SEGS} from './skeleton.js';
import {drawGroundShadow, drawFX} from './effects.js';
import {fur} from './material.js';
import {buildCatSurface} from './geometry.js';
import {CLIPS} from './clips.js';
import {Pose} from './pose.js';
import {british, silver, ragdoll, ginger, tuxedo, golden, lihua} from './coats.js';
import {COL_TAIL_ROOT, COL_POINT} from './palette.js';
import {blend32} from '../../engine/render/color.js';
import {smoothstep} from '../../engine/math.js';
import {CAT_COAT_IDS} from '../../engine/render/gpu.js';
import {personalities} from './personality.js';

function cat(id, label, coat) {
  const tailCols = new Uint32Array(TAIL_SEGS + 1);
  for (let i = 0; i <= TAIL_SEGS; i++) {
    tailCols[i] = coat
      ? coat.tail(i / TAIL_SEGS)
      : blend32(COL_TAIL_ROOT, COL_POINT, smoothstep(0.0, 0.52, i / TAIL_SEGS));
  }
  return Object.assign(defineAnimal({
    id, label, pose: Pose, skeleton: felineSkeleton, clips: CLIPS,
    skin: {
      build: (surface, rig) => buildCatSurface(surface, rig, coat),
      material: fur(coat), shadow: drawGroundShadow, effects: drawFX,
      gpuSpec: {kind: 'cat', variant: CAT_COAT_IDS[id] ?? 0, tailCols}
    }
  }), {personality: personalities[id]});
}

export const siamese = cat('siamese', '暹罗猫');
export const cats = [
  cat('ginger', '田园橘白', ginger),
  siamese,
  cat('british', '英短蓝猫', british),
  cat('silver', '美短银虎斑', silver),
  cat('ragdoll', '布偶猫', ragdoll),
  cat('tuxedo', '奶牛猫', tuxedo),
  cat('golden', '金黄虎斑', golden),
  cat('lihua', '狸花猫', lihua)
];

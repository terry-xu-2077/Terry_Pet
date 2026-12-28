import {defineAnimal} from '../../engine/runtime.js';
import {felineSkeleton, TAIL_SEGS} from './skeleton.js';
import {drawGroundShadow, drawFX} from './effects.js';
import {fur} from './material.js';
import {buildCatSurface} from './geometry.js';
import {CLIPS} from './clips.js';
import {Pose} from './pose.js';
import {british, silver, ragdoll, ginger, tuxedo, golden, lihua, whiteCat} from './coats.js';
import {coatPalette} from '../coat-colors.js';
import {blend32} from '../../engine/render/color.js';
import {smoothstep} from '../../engine/math.js';
import {CAT_COAT_IDS} from '../../engine/render/gpu.js';
import {personalities} from './personality.js';

function cat(id, label, pattern) {
  function createSkin(colors) {
    const palette = coatPalette(id, colors);
    const coat = pattern?.(palette);
    const tailCols = new Uint32Array(TAIL_SEGS + 1);
    for (let i = 0; i <= TAIL_SEGS; i++) {
      const u = i / TAIL_SEGS;
      tailCols[i] = coat ? coat.tail(u) : blend32(palette[6], palette[2], smoothstep(0, 0.52, u));
    }
    return {
      build: (surface, rig) => buildCatSurface(surface, rig, coat),
      material: fur(coat, palette, tailCols), shadow: drawGroundShadow, effects: drawFX,
      gpuSpec: {kind: 'cat', variant: CAT_COAT_IDS[id] ?? 0, tailCols, palette}
    };
  }
  return Object.assign(defineAnimal({
    id, label, pose: Pose, skeleton: felineSkeleton, clips: CLIPS, skin: createSkin()
  }), {createSkin, personality: personalities[id]});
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
  cat('lihua', '狸花猫', lihua),
  cat('whiteCat', '白色异瞳猫', whiteCat)
];

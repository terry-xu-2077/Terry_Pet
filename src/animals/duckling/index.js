import {coatPalette} from '../coat-colors.js';
import { createDuckSkin } from './skin.js';
import { defineAnimal } from '../../engine/runtime.js';
import { DUCK_PLUMAGE_IDS } from '../../engine/render/gpu.js';
import {V3} from '../../engine/math.js';
import {duckPose, sides} from './pose.js';
import {duckClips} from './clips.js';
import {whiteDuck, mallard} from './plumages.js';

export const duckSkeleton = {
  // Foot targets stay in model space while the torso sways over them.
  constrain(pose, {place0}) {
    return {projectFoot: side => place0(pose[side + 'Foot'])};
  },
  bones: [
    {id: 'body', parent: 'root', channel: 'body'},
    {id: 'tail', parent: 'body', channel: 'tail', offset: V3(0, 4, -14)},
    {id: 'tailTip', parent: 'tail', offset: V3(0, 7, -13)},
    {id: 'head', parent: 'body', channel: 'head'},
    {id: 'bill', parent: 'head', offset: V3(0, -6, 18)},
    ...sides.flatMap(([side, sign]) => [
      {id: side + 'Eye', parent: 'head', offset: V3(10 * sign, 0, 16)},
      {id: side + 'Wing', parent: 'body', channel: side + 'Wing', limits: {roll: [-1.3, 1.3]}},
      {id: side + 'Tip', parent: side + 'Wing', channel: side + 'Tip', offset: V3(19 * sign, 0, 0), color: '#d96b38'},
      {id: side + 'Hip', parent: 'body', offset: V3(7 * sign, -6, 2)},
      {id: side + 'Foot', parent: side + 'Hip', contact: side + 'Foot',
        point: rig => rig.projectFoot(side)}
    ])
  ]
};

function duck(id, label, pattern) {
  function createSkin(colors) {
    const palette = coatPalette(id, colors);
    const skin = createDuckSkin(pattern?.(palette), palette);
    skin.gpuSpec = {kind: 'duck', variant: DUCK_PLUMAGE_IDS[id] ?? 0, palette};
    return skin;
  }
  return Object.assign(defineAnimal({
    id, label, pose: duckPose, skeleton:duckSkeleton, groundContact:p=>p.root.pivotY/26, skin: createSkin(), clips: duckClips
  }), {createSkin});
}

export const duckling = duck('duckling', '小黄鸭');
export const ducks = [
  duckling,
  duck('whiteDuck', '小白鸭', whiteDuck),
  duck('mallard', '绿头鸭', mallard)
];

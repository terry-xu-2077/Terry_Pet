import {defineAnimal} from '../../engine/runtime.js';
import {hamsterBodyScale} from '../body-scale.js';
import {hamsterPose, hamsterClips} from './clips.js';
import {skeleton, createSkin} from './skin.js';
import {createHamsterBehavior} from './behavior.js';

const shared = {
  species: '仓鼠',
  createBehavior: createHamsterBehavior,
  tap: 'tap',
  intercept: null,
  call: 'squeak',
  ballReach: 34,
  personality: {
    label: '机灵贪吃',
    talkative: 0.56,
    playful: 0.72,
    lazy: 0.44,
    curiosity: 0.88,
    clingy: 0.58,
    ballDrive: 0.68,
    agility: 0.84,
    endurance: 0.52
  },
  hints: ['移动鼠标引导小仓鼠 · 轻抚小脑袋鼓腮', '抛出网球 · 仓鼠会快跑追球，用前爪轻推'],
  actions: [
    ['follow', '自由跟随', 'walk', 55, 0.25],
    ['run', '快速奔跑', 'run', 62, 0.32],
    ['sit', '坐下', 'sit', 0, 0.1],
    ['nibble', '嗑瓜子', 'nibble', -12, 0.35],
    ['stuff', '鼓腮', 'stuff', 0, 0.45],
    ['wash', '洗脸', 'wash', -15, 0.35],
    ['squeak', '吱吱叫', 'squeak', -20, 0.34],
    ['roll', '打滚', 'roll', 35, 0.28],
    ['tennis', '玩网球', 'run', 60, 0.28],
    ['sleep', '蜷睡', 'sleep', -22, 0.15]
  ]
};

function makeHamster(id, label) {
  const skinFor = colors => createSkin(colors, id);
  return {
    ...defineAnimal({id, label, skeleton, pose: hamsterPose, clips: hamsterClips, skin: skinFor(), bodyScale: hamsterBodyScale}),
    ...shared,
    createSkin: skinFor
  };
}

export const goldenHamster = makeHamster('goldenHamster', '金丝熊');
export const silverHamster = makeHamster('silverHamster', '银狐');
export const greyHamster = makeHamster('greyHamster', '烟灰熊');
export const hamsters = [goldenHamster, silverHamster, greyHamster];

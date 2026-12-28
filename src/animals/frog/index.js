import {defineAnimal} from '../../engine/runtime.js';
import {frogPose, frogClips} from './clips.js';
import {skeleton, createSkin} from './skin.js';
import {createFrogBehavior} from './behavior.js';
import {ballReach} from './tongue.js';

export const frog = {
  ...defineAnimal({id:'frog', label:'小青蛙', skeleton, pose:frogPose, clips:frogClips, skin:createSkin()}),
  species:'青蛙', createSkin, createBehavior:createFrogBehavior, tap:'tap', intercept:'pounce', call:'croak',
  personality:{label:'好奇慢热', talkative:0.52, playful:0.63, lazy:0.56, curiosity:0.86,
    clingy:0.45, ballDrive:0.67, agility:0.79, endurance:0.44},
  ballReach,
  hints:['近处爬行，远处跳跃 · 点击身边吐舌', '抛出网球 · 小青蛙会弹舌击球'],
  actions:[
    ['follow', '自由跟随', 'walk', 45, 0.45],
    ['sit', '蹲坐', 'sit', 0, 0],
    ['tilt', '歪头', 'tilt', 0, 0.45],
    ['croak', '鼓腮', 'croak', -30, 0.31],
    ['jump', '弹跳', 'jump', -70, 0.30],
    ['roll', '翻肚皮', 'roll', 25, 0.5],
    ['swim', '蛙泳', 'swim', -115, 0.45],
    ['tennis', '玩网球', 'tap', 60, 0.42],
    ['sleep', '趴睡', 'sleep', -20, 0.1]
  ]
};

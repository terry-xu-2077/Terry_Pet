import {companions} from './companions/index.js';
import {frogs} from './frog/index.js';
import {hamsters} from './hamster/index.js';
import {cats} from './cat/index.js';
import {createCatBehavior} from './cat/behavior.js';
import {ducks} from './duckling/index.js';
import {createDuckBehavior} from './duckling/behavior.js';

// Each action specifies a mode and the pose, heading and phase used by its thumbnail.
const feline = {
  species: '猫', call:'meow', slots: ['neck', 'ears', 'head', 'face'], intercept: 'pounce', createBehavior: createCatBehavior, tap: 'paw',
  hints: ['移动鼠标引导小猫 · 轻抚猫头呼噜', '点击地面拍爪 · 拖动抛出网球'],
  actions: [
    ['follow', '自由跟随', 'walk', 90, 0.22],
    ['sit', '坐下', 'sit', 0, 0],
    ['paw', '拍爪', 'pawLeft', 0, 0.38],
    ['meow', '喵叫', 'meow', -15, 0.42],
    ['roll', '打滚', 'roll', 35, 0.25],
    ['stretch', '伸懒腰', 'stretch', -55, 0.45],
    ['tennis', '玩网球', 'run', 65, 0.30],
    ['sleep', '睡觉', 'sleep', 0, 0.25]
  ]
};
const duck = {
  species: '鸭', call:'quack', slots: ['neck', 'head', 'face'], createBehavior: createDuckBehavior, tap: 'peck',
  hints: ['移动鼠标引导小鸭 · 点击身边啄地', '试试展翅、踏步转圈或划水'],
  actions: [
    ['follow', '自由跟随', 'walk', 55, 0.22],
    ['run', '大步奔跑', 'run', 62, 0.04],
    ['fly', '飞行', 'fly', 27, 0.44],
    ['flap', '拍翅', 'flap', 0, 0.15],
    ['dance', '摇摆舞', 'dance', 0, 0.28],
    ['roll', '后滚', 'roll', 55, 0.3],
    ['spin', '踏步转圈', 'spin', -15, 0.24],
    ['jump', '展翅跳', 'jump', -25, 0.34],
    ['swim', '划水', 'swim', 45, 0.26],
    ['sleep', '打盹', 'sleep', -25, 0.1]
  ]
};

const roster = [
  ...cats.map(cat => ({...cat, ...feline})),
  ...ducks.map(entry => ({...entry, ...duck})),
  ...frogs.map(entry => ({...entry, slots:duck.slots})),
  ...hamsters.map(entry => ({...entry, slots:duck.slots})),
  ...companions.map(entry => ({...entry, slots:duck.slots}))
];

export const animals=roster.map(animal=>({
  ...animal,
  actions:animal.actions.flatMap(action=>action[0]==='roll'?
    [['roll','后滚','roll',60,.3],['rollForward','前滚','rollForward',60,.3]]:[action])
}));

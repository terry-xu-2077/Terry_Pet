import { clipPounce, clipWash, clipKnead, clipPet } from './interaction.js';
import {
  clipPawLeft, clipPawRight, clipPawBoth, clipStretch, clipMeow, clipPurr360,
  clipSpinFall, clipRoll, clipDrink, clipEat, clipBeg
} from './actions.js';
import { clipSit, clipLoading, clipLieDown, clipSleep, clipWake } from './rest.js';
import { clipIdle, clipWalk, clipRun, WALK_CFG, RUN_CFG } from './locomotion.js';

export const CLIPS = {
  idle:     {label: '待机',     duration: 4.00, loop: true,  frames: 32, pose: clipIdle},
  walk:     {label: '走路',     duration: 0.76, loop: true,  frames: 16, pose: clipWalk, sync: 'gait', stride: WALK_CFG.stride},
  run:      {label: '小跑',     duration: 0.46, loop: true,  frames: 12, pose: clipRun,  sync: 'gait', stride: RUN_CFG.stride},
  pounce:   {label: '猛扑',     duration: 1.55, loop: false, frames: 36, pose: clipPounce, next: 'idle'},
  sit:      {label: '坐下',     duration: 4.00, loop: true,  frames: 32, pose: clipSit},
  loading:  {label: '歪头',     duration: 3.20, loop: true,  frames: 32, pose: clipLoading},
  wash:     {label: '洗脸',     duration: 2.50, loop: false, frames: 32, pose: clipWash,   next: 'sit'},
  knead:    {label: '踩奶',     duration: 2.65, loop: false, frames: 32, pose: clipKnead,  next: 'sit'},
  pet:      {label: '撸猫呼噜', duration: 3.00, loop: true,  frames: 32, pose: q => clipPet(q, 0.35, true)},
  lieDown:  {label: '趴下',     duration: 2.10, loop: false, frames: 32, pose: clipLieDown, next: 'sleep'},
  sleep:    {label: '睡觉',     duration: 3.60, loop: true,  frames: 32, pose: clipSleep},
  wake:     {label: '醒来',     duration: 2.80, loop: false, frames: 42, pose: clipWake,   next: 'idle'},
  pawLeft:  {label: '左爪拍',   duration: 0.42, loop: false, frames: 16, pose: clipPawLeft,  next: 'idle'},
  pawRight: {label: '右爪拍',   duration: 0.42, loop: false, frames: 16, pose: clipPawRight, next: 'idle'},
  pawBoth:  {label: '双爪拍',   duration: 0.52, loop: false, frames: 20, pose: clipPawBoth,  next: 'idle'},
  stretch:  {label: '伸懒腰',   duration: 2.80, loop: true,  frames: 24, pose: clipStretch},
  meow:     {label: '喵叫',     duration: 1.10, loop: false, frames: 28, pose: clipMeow,     next: 'idle'},
  purr360:  {label: '转圈呼噜', duration: 2.60, loop: false, frames: 40, pose: clipPurr360,  next: 'idle'},
  spinFall: {label: '转晕仰肚', duration: 3.60, loop: false, frames: 48, pose: clipSpinFall, next: 'idle'},
  roll:     {label: '后滚',     duration: 0.75, loop: false, frames: 28, pose: clipRoll, next: 'idle'},
  rollForward: {label: '前滚', duration: 0.75, loop: false, frames: 28, pose: q => clipRoll(q, 1), next: 'idle'},
  drink:    {label: '喝水',     duration: 1.50, loop: true,  frames: 24, pose: clipDrink},
  eat:      {label: '吃粮',     duration: 1.40, loop: true,  frames: 24, pose: clipEat},
  beg:      {label: '讨食',     duration: 2.20, loop: true,  frames: 32, pose: clipBeg}
};

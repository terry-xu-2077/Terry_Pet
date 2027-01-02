import {furnitureAntics} from './furniture.js';

export const hamsterHoldRange = [30,120];
export const defaultChanceMultiplier = 10;

// IDs are save data. Display names can change without losing progress.
export const antics = {
  ...furnitureAntics,
  cheekPouch:    {name:'嘴里藏了谁', chance:0.12, minutes:4, duration:hamsterHoldRange[1]+2.9},
  fireYawn:      {name:'哈欠喷火了', chance:0.50/defaultChanceMultiplier, minutes:3, duration:3.1},
  typingOverload:{name:'打字过载', chance:0.12, minutes:8, duration:2.45},
  rebound:       {name:'自食其果', chance:0.05, minutes:3, duration:1.28},
  yarnSnag:      {name:'毛线缠身', chance:0.03, minutes:8, duration:2.14},
  airBump:       {name:'空中相撞', chance:0.03, minutes:8, duration:1.52},
  frogPerch:     {name:'青蛙落在鸭子头顶', chance:0.01, minutes:15, duration:2.10},
  tongueKnot:    {name:'双蛙舌头打结', chance:0.03, minutes:8, duration:1.76},
  duckDomino:    {name:'鸭群连环追尾', chance:0.05, minutes:3, duration:1.94},
  bowling:       {name:'仓鼠保龄球', chance:0.01, minutes:15, duration:1.62},
  duckRide:      {name:'猫咪搭鸭子便车', chance:0.01, minutes:15, duration:2.25},
  catRide:       {name:'仓鼠骑猫', chance:0.01, minutes:15, duration:2.48},
  frogBoost:     {name:'青蛙借力跳', chance:0.03, minutes:8, duration:1.68},
  catBalance:    {name:'猫咪踩球杂耍', species:'猫', chance:0.03, minutes:8, duration:1.96},
  duckBalance:   {name:'鸭子踩球拍翅', retired:true, species:'鸭', chance:0.03, minutes:8, duration:1.96},
  hamsterWheel:  {name:'仓鼠把球当跑轮', retired:true, species:'仓鼠', chance:0.03, minutes:8, duration:1.78},
  stickyBall:    {name:'青蛙被球拖着跑', species:'青蛙', chance:0.03, minutes:8, duration:1.18},
  skid:          {name:'扑空急刹车', chance:0.05, minutes:3, duration:0.78},
  rollingHamster:{name:'青蛙追错了球', species:'青蛙', chance:0.01, minutes:15, duration:1.20},
  tailHunt:      {name:'尾巴尖上的猎物', species:'青蛙', chance:0.005, minutes:120, duration:1.58}
};

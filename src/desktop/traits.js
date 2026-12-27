import {clinginess} from '../engine/clingy.js';
import {clamp} from '../engine/math.js';

const budget = 40;
const min = 1;
const max = 10;
const fields = {
  talkative: ['话痨程度', '更常主动叫唤'],
  playful: ['活泼贪玩', '更愿意开始玩耍'],
  lazy: ['慵懒爱睡', '更倾向于休息'],
  ballDrive: ['追球执着', '玩球兴趣保持得更久'],
  clingy: ['粘人度', '独处时更快来找你，也会多陪你一会'],
  agility: ['敏捷', '影响迎击来球的反应与击球准确性'],
  endurance: ['耐力', '影响能连续奔跑多久']
};

function toPoints(value, fallback = 0.5) {
  return clamp(Math.round((Number.isFinite(value) ? value : fallback) * max), min, max);
}

function normalize(personality) {
  const traits = Object.keys(fields).map(key => ({
    key,
    points: toPoints(personality[key], key === 'clingy' ? clinginess(personality) : 0.5),
    remainder: 0
  }));
  const total = traits.reduce((sum, trait) => sum + trait.points, 0);
  if (total > budget) {
    const base = min * traits.length;
    const available = budget - base;
    for (const trait of traits) {
      const scaled = (trait.points - min) * available / (total - base);
      trait.points = min + Math.floor(scaled);
      trait.remainder = scaled % 1;
    }
    const leftover = budget - traits.reduce((sum, trait) => sum + trait.points, 0);
    const byRemainder = [...traits].sort((a, b) => b.remainder - a.remainder);
    for (const trait of byRemainder.slice(0, leftover)) trait.points++;
  }
  return {...personality, ...Object.fromEntries(traits.map(({key, points}) => [key, points / max]))};
}

export const desktopTraits = {budget, min, max, fields, normalize};

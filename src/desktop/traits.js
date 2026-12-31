import {personalityPresets} from '../behavior/presets.js';
import {clinginess} from '../engine/clingy.js';
import {clamp} from '../engine/math.js';

const budget = 32;
const legacyBudget = 45;
const min = 1;
const max = 10;
const fields = {
  talkative: ['话痨', '更常主动叫唤'],
  playful: ['贪玩', '更愿意开始玩耍'],
  lazy: ['爱睡', '更倾向于休息'],
  ballDrive: ['兴趣', '玩球兴趣保持得更久，也更容易回应同伴的问候'],
  curiosity: ['好奇', '更愿意探索周围、接近同伴，碰面时也更容易打招呼'],
  clingy: ['粘人', '更常待在你身边，工作时陪你打字'],
  agility: ['敏捷', '影响迎击来球的反应与击球准确性'],
  endurance: ['耐力', '影响持续奔跑和跟上高速打字的时间']
};

function toPoints(value, fallback = 0.5) {
  return clamp(Math.round((Number.isFinite(value) ? value : fallback) * max), min, max);
}

function normalize(personality, limit = budget) {
  const keys = Object.keys(fields);
  const traits = keys.map(key => ({
    key,
    points: toPoints(personality[key], key === 'clingy' ? clinginess(personality) : 0.5),
    remainder: 0
  }));
  const total = traits.reduce((sum, trait) => sum + trait.points, 0);
  if (total > limit) {
    const base = min * traits.length;
    const available = limit - base;
    for (const trait of traits) {
      const scaled = (trait.points - min) * available / (total - base);
      trait.points = min + Math.floor(scaled);
      trait.remainder = scaled % 1;
    }
    const leftover = limit - traits.reduce((sum, trait) => sum + trait.points, 0);
    const byRemainder = [...traits].sort((a, b) => b.remainder - a.remainder);
    for (const trait of byRemainder.slice(0, leftover)) trait.points++;
  }
  return {...personality, ...Object.fromEntries(traits.map(({key, points}) => [key, points / max]))};
}

// Pick a temperament, emphasize one of its strengths, then vary one more
// point freely. Transfers keep the total exact, even for older pets.
function randomize(limit = budget, random = Math.random) {
  const pick = list => list[Math.floor(random() * list.length)];
  const ability = () => Math.floor(limit / 8) - 1 + Math.floor(random() * 4);
  const agility = ability(), endurance = ability();
  const keys = Object.keys(fields);
  const preset = pick(personalityPresets(keys, limit - agility - endurance));
  const points = {...preset.points, agility, endurance};
  const strongest = Math.max(...Object.values(preset.points));
  const focus = pick(Object.keys(preset.points).filter(key => points[key] === strongest));
  function transfer(to) {
    const from = pick(keys.filter(key => key !== to && points[key] > min));
    if (!from || points[to] >= max) return;
    points[from]--;
    points[to]++;
  }
  transfer(focus);
  if (random() < 0.5) transfer(focus);
  transfer(pick(keys));
  return Object.fromEntries(keys.map(key => [key, points[key] / max]));
}

// Existing pets get at least the current budget (32), while legacy higher-budget pets keep theirs.
function savedBudget(profile) {
  if (!profile) return budget;
  if (Number.isInteger(profile.pointBudget)) return clamp(profile.pointBudget, budget, legacyBudget);
  const points = Object.keys(fields).reduce((sum, key) =>
    sum + toPoints(profile.personality[key], key === 'clingy' ? clinginess(profile.personality) : 0.5), 0);
  return clamp(points, budget, legacyBudget);
}

export const desktopTraits = {budget, min, max, fields, normalize, randomize, savedBudget};

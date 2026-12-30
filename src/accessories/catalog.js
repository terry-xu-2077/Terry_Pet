import {collection,hats,pendants,masks} from './collection.js';
import {readCoat} from '../animals/coat-colors.js';

// Palette order is shared by the color controls and the surface builders.
export const items = {
  ...collection,
  glasses: {label: '圆框眼镜', fields: ['镜框', '铰链'], colors: ['#49352d', '#edb85e']},
  sunglasses: {label: '炫酷墨镜', fields: ['镜框', '反光'], colors: ['#232024', '#ffffff']},
  bow: {label: '蝴蝶结', fields: ['缎带', '结心'], colors: ['#56afe3', '#93dcfa']},
  bell: {label: '项圈铃铛', fields: ['项圈', '铃铛'], colors: ['#ea6568', '#ffbf36']},
  clover: {label: '四叶草', fields: ['叶片', '中心', '项圈'], colors: ['#58bc77', '#ffe172', '#268069']},
  flower: {label: '花朵', fields: ['花瓣', '花心'], colors: ['#ff94a9', '#ffd466']},
  crown: {label: '小皇冠', fields: ['冠身'], colors: ['#ffcc05']},
  cap: {label: '棒球帽', fields: ['帽身', '拼色', '帽檐'], colors: ['#ee6546', '#fff8e9', '#309c98']},
  straw: {label: '小花草帽', fields: ['草帽', '帽带', '花瓣', '花心'], colors: ['#f6bd72', '#ad6642', '#fffdf1', '#ffbf28']},
  topHat: {label: '高顶礼帽', fields: ['帽身', '帽带'], colors: ['#242226', '#f7f4ee']},
  cowboyHat: {label: '牛仔帽', fields: ['帽身', '帽带'], colors: ['#b65d2e', '#4c3225']},
  headphones: {label: '星星耳机', fields: ['外壳', '软垫', '星星'], colors: ['#ff9fb5', '#d35877', '#fff2f1']}
};

export const slots = {
  face: {label: '面饰', options: ['glasses', 'sunglasses', ...Object.keys(masks)]},
  neck: {label: '颈饰', options: ['bow', 'bell', 'clover', ...Object.keys(pendants)]},
  ears: {label: '耳花', options: ['left', 'right', 'both']},
  head: {label: '头饰', options: ['cap', 'straw', 'topHat', 'cowboyHat', 'headphones', 'crown', ...Object.keys(hats)]}
};
const catHead = {label:slots.head.label, options:['crown', 'topHat', 'cowboyHat', ...Object.keys(hats)]};
export const slotFor = (pet, slot) => slot === 'head' && pet.species === '猫' ? catHead : slots[slot];

const flowerLabels = {left: '左耳花', right: '右耳花', both: '双耳花'};
export const itemId = (slot, choice) => slot === 'ears' ? 'flower' : choice;
export const labelFor = (slot, choice) => slot === 'ears' ? flowerLabels[choice] : items[choice].label;

export function readOutfit(pet, saved) {
  const outfit = {colors: {}};
  if (saved?.lastRoll?.id === pet.id) outfit.lastRoll = {id:pet.id,colors:readCoat(pet.id,saved.lastRoll.colors)};
  if (saved?.coat?.id === pet.id) outfit.coat = {id: pet.id, colors: readCoat(pet.id, saved.coat.colors)};
  // Older profiles stored only the active colors. Keep a way back after trying a preset.
  const custom=saved?.customCoat ?? (!saved?.lastRoll ? saved?.coat : undefined);
  if (custom?.id === pet.id) outfit.customCoat={id:pet.id,colors:readCoat(pet.id,custom.colors)};
  for (const slot of pet.slots) {
    const {options} = slotFor(pet, slot);
    if (options.includes(saved?.[slot])) outfit[slot] = saved[slot];
    for (const choice of options) {
      const id = itemId(slot, choice);
      if (outfit.colors[id]) continue;
      outfit.colors[id] = items[id].colors.map((fallback, i) => {
        const hex = saved?.colors?.[id]?.[i];
        // Upgrade the former default yellows while retaining custom colors.
        if (id === 'crown' && typeof hex === 'string' && ['#f4e466', '#ffcf49'].includes(hex.toLowerCase())) return fallback;
        return typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex) ? hex : fallback;
      });
    }
  }
  return outfit;
}

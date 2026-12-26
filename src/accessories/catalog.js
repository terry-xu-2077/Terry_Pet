// Palette order is shared by the color controls and the surface builders.
export const items = {
  bow: {label: '蝴蝶结', fields: ['缎带', '结心'], colors: ['#56afe3', '#93dcfa']},
  bell: {label: '项圈铃铛', fields: ['项圈', '铃铛'], colors: ['#ea6568', '#ffbf36']},
  clover: {label: '四叶草', fields: ['叶片', '中心', '项圈'], colors: ['#58bc77', '#ffe172', '#268069']},
  flower: {label: '花朵', fields: ['花瓣', '花心'], colors: ['#ff94a9', '#ffd466']},
  cap: {label: '棒球帽', fields: ['帽身', '拼色', '帽檐'], colors: ['#ee6546', '#fff8e9', '#309c98']},
  straw: {label: '小花草帽', fields: ['草帽', '帽带', '花瓣', '花心'], colors: ['#f6bd72', '#ad6642', '#fffdf1', '#ffbf28']},
  headphones: {label: '爱心耳机', fields: ['外壳', '软垫', '爱心'], colors: ['#ff9fb5', '#d35877', '#fff2f1']}
};

export const slots = {
  neck: {label: '颈饰', options: ['bow', 'bell', 'clover']},
  ears: {label: '耳花', options: ['left', 'right', 'both']},
  head: {label: '头饰', options: ['cap', 'straw', 'headphones']}
};
const flowerLabels = {left: '左耳花', right: '右耳花', both: '双耳花'};
export const itemId = (slot, choice) => slot === 'ears' ? 'flower' : choice;
export const labelFor = (slot, choice) => slot === 'ears' ? flowerLabels[choice] : items[choice].label;

export function readOutfit(pet, saved) {
  const outfit = {colors: {}};
  for (const slot of pet.slots) {
    if (slots[slot].options.includes(saved?.[slot])) outfit[slot] = saved[slot];
    for (const choice of slots[slot].options) {
      const id = itemId(slot, choice);
      if (outfit.colors[id]) continue;
      outfit.colors[id] = items[id].colors.map((fallback, i) => {
        const hex = saved?.colors?.[id]?.[i];
        return typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex) ? hex : fallback;
      });
    }
  }
  return outfit;
}

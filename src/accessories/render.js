import {packRGBA, velvet32} from '../engine/render/color.js';
import {smoothstep} from '../engine/math.js';
import {itemId} from './catalog.js';
import {buildNeck} from './neck.js';
import {buildHead, buildFlowers} from './head.js';

// The animal occupies the low half of the 8-bit part buffer. Each outfit
// compiles a small independent palette, reused for every frame and view.
const FIRST = 128;
const builders = {neck: buildNeck, ears: buildFlowers, head: buildHead};
function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return packRGBA(n >> 16, (n >> 8) & 255, n & 255);
}

export function createDecoration(pet, outfit) {
  const palette = [];
  const layers = pet.slots.filter(slot => outfit[slot]).map(slot => {
    const choice = outfit[slot];
    const ids = outfit.colors[itemId(slot, choice)].map(hex => FIRST + palette.push(rgb(hex)) - 1);
    return {build: builders[slot], choice, ids};
  });
  if (!layers.length) return null;
  const decorate = (surface, rig, skin) => {
    for (const {build, choice, ids} of layers) build(surface, rig, choice, ids);
    return {
      prepare(rig, aa) {
        const pixel = skin.prepare(rig, aa);
        return (id, x, y, z, light, rim) => id >= FIRST
          ? velvet32(palette[id - FIRST], light, rim)
          : pixel(id, x, y, z, light, rim);
      },
      castsCrease: id => id >= FIRST || skin.castsCrease(id),
      samePlushGroup: (id, other) => id >= FIRST || other >= FIRST
        ? id === other : skin.samePlushGroup(id, other),
      creaseWeight(id, other, dz) {
        if (id < FIRST && other < FIRST) return skin.creaseWeight(id, other, dz);
        const strength = id >= FIRST && other >= FIRST ? 0.4 : 0.83;
        return strength * smoothstep(0.5, 3.2, dz);
      }
    };
  };
  decorate.palette = palette;
  return decorate;
}

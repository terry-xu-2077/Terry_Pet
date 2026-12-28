import {packedColor} from '../animals/coat-colors.js';
import {velvet32} from '../engine/render/color.js';
import {smoothstep} from '../engine/math.js';
import {itemId} from './catalog.js';
import {buildGlasses} from './glasses.js';
import {buildNeck} from './neck.js';
import {buildHead, buildFlowers} from './head.js';

// The animal occupies the low half of the 8-bit part buffer. Each outfit
// compiles a small independent palette, reused for every frame and view.
const FIRST = 128;
// Keep the low four bits as palette index. Thin wires need a lighter crease.
const WIRE = 16;
const builders = {face: buildGlasses, neck: buildNeck, ears: buildFlowers, head: buildHead};

export function createDecoration(pet, outfit) {
  const palette = [];
  const layers = pet.slots.filter(slot => outfit[slot]).map(slot => {
    const choice = outfit[slot];
    const start = FIRST + (slot === 'face' ? WIRE : 0);
    const ids = outfit.colors[itemId(slot, choice)].map(hex => start + palette.push(packedColor(hex)) - 1);
    return {build: builders[slot], choice, ids};
  });
  const customSkin = outfit.coat?.id === pet.id ? pet.createSkin(outfit.coat.colors) : null;
  if (!layers.length && !customSkin) return null;
  const decorate = (surface, rig, skin) => {
    if (!layers.length) return skin;
    for (const {build, choice, ids} of layers) build(surface, rig, choice, ids, pet);
    return {
      prepare(rig, aa) {
        const pixel = skin.prepare(rig, aa);
        return (id, x, y, z, light, rim) => id >= FIRST
          ? velvet32(palette[id & 15], light, rim)
          : pixel(id, x, y, z, light, rim);
      },
      castsCrease: id => id >= FIRST || skin.castsCrease(id),
      samePlushGroup: (id, other) => id >= FIRST || other >= FIRST
        ? id === other : skin.samePlushGroup(id, other),
      creaseWeight(id, other, dz) {
        if (id < FIRST && other < FIRST) return skin.creaseWeight(id, other, dz);
        const strength = id >= FIRST + WIRE ? 0.18 : id >= FIRST && other >= FIRST ? 0.4 : 0.83;
        return strength * smoothstep(0.5, 3.2, dz);
      }
    };
  };
  decorate.skin = customSkin;
  decorate.palette = palette;
  return decorate;
}

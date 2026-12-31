import {packedColor} from '../animals/coat-colors.js';
import {packRGBA, velvet32} from '../engine/render/color.js';
import {smoothstep} from '../engine/math.js';
import {legacyPresetFit, presetFit} from './fit-presets.js';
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

export function createDecoration(pet, outfit, fits) {
  const palette = [];
  const layers = pet.slots.filter(slot => outfit[slot]).map(slot => {
    const choice = outfit[slot];
    const start = FIRST + (slot === 'face' ? WIRE : 0);
    const ids = outfit.colors[itemId(slot, choice)].map(hex => start + palette.push(packedColor(hex)) - 1);
    if (choice === 'crown') {
      const gold = palette[ids[0] - start];
      const r = gold & 255, g = (gold >>> 8) & 255, b = (gold >>> 16) & 255;
      // Warm yellow toward amber, but keep neutral and custom hues in family.
      const warmth = Math.max(0, Math.min(r, g) - b) / 255;
      const lining = packRGBA(Math.round(r * (0.78 + 0.25 * warmth)),
        Math.round(g * (0.78 - 0.025 * warmth)), Math.round(b * 0.78));
      ids.push(start + palette.push(lining) - 1);
    }
    const key = slot + ':' + choice;
    const preset = presetFit(pet.id, key);
    const overrides = fits?.[key];
    const fit = preset || overrides
      ? {...preset, ...overrides, legacy: legacyPresetFit(pet.id, key)}
      : undefined;
    return {build: builders[slot], choice, ids, fit};
  });
  const customSkin = outfit.coat?.id === pet.id ? pet.createSkin(outfit.coat.colors) : null;
  if (!layers.length && !customSkin) return null;
  const decorate = (surface, rig, skin) => {
    if (!layers.length) return skin;
    for (const {build, choice, ids, fit} of layers) build(surface, rig, choice, ids, pet, fit);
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
  decorate.glasses = Boolean(outfit.face);
  decorate.skin = customSkin;
  decorate.palette = palette;
  return decorate;
}

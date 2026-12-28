import {clamp} from '../engine/math.js';
import {buildPersonality, loadSavedProfile, presetForAnimal} from '../lan/onboarding.js';

import {desktopTraits} from './traits.js';

export const desktopProfileKey = 'TerryPet.desktop.profile.v1';
export const rosterKey = 'TerryPet.desktop.roster.v1';
export const defaultDesktopAnimal = 'siamese';
export const profileKey = id => id === 'main' ? desktopProfileKey : `${desktopProfileKey}.${id}`;

export function readRoster() {
  try {
    const roster = JSON.parse(localStorage.getItem(rosterKey));
    if (roster?.pets?.length && roster.enabled?.length) {
      const previousSize = roster.pets.find(pet => pet.id === roster.enabled[0])?.size;
      const size = roster.size ?? previousSize ?? 100;
      return {
        pets: roster.pets.map(({id}) => ({id})),
        enabled: roster.enabled,
        size: Number.isFinite(size) ? clamp(size, 70, 140) : 100
      };
    }
  } catch {}
  return {pets: [{id: 'main'}], enabled: ['main'], size: 100};
}

export function writeRoster(roster) {
  localStorage.setItem(rosterKey, JSON.stringify(roster));
}

export function readDesktopProfile(id = 'main') {
  const animalId = id === 'main' ? defaultDesktopAnimal : 'ginger';
  const saved = loadSavedProfile(profileKey(id));
  const pointBudget = desktopTraits.savedBudget(saved);
  const profile = saved ?? {
    username: '铲屎官',
    petName: '',
    animalId,
    outfit: {},
    personality: presetForAnimal(animalId)
  };
  const personality = {...presetForAnimal(profile.animalId), ...profile.personality};
  return {...profile, pointBudget, personality: buildPersonality(desktopTraits.normalize(personality, pointBudget), personality.label)};
}

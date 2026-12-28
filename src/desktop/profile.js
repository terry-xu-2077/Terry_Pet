import {clamp} from '../engine/math.js';
import {BALL_TYPES} from '../lan/balls.js';
import {buildPersonality, loadSavedProfile, presetForAnimal} from '../lan/onboarding.js';

import {desktopTraits} from './traits.js';

export const desktopProfileKey = 'TerryPet.desktop.profile.v1';
export const rosterKey = 'TerryPet.desktop.roster.v1';
export const defaultDesktopAnimal = 'siamese';
export const profileKey = id => id === 'main' ? desktopProfileKey : `${desktopProfileKey}.${id}`;
export const behaviorKey = 'TerryPet.desktop.behavior.v1';
export const ballTypeKey = 'TerryPet.desktop.ball.v1';

export function readDesktopBall() {
  try {
    const saved = JSON.parse(localStorage.getItem(ballTypeKey));
    const ballType = BALL_TYPES[saved?.ballType] ? saved.ballType : 'yarn';
    const colorIdx = Number.isInteger(saved?.colorIdx) ? saved.colorIdx : 0;
    return {ballType, colorIdx};
  } catch {
    return {ballType: 'yarn', colorIdx: 0};
  }
}

export function writeDesktopBall(spec = {}) {
  const ballType = BALL_TYPES[spec?.ballType] ? spec.ballType : 'yarn';
  const colorIdx = Number.isInteger(spec?.colorIdx) ? ((spec.colorIdx % 5) + 5) % 5 : 0;
  const next = {ballType, colorIdx};
  try {
    localStorage.setItem(ballTypeKey, JSON.stringify(next));
  } catch {}
  return next;
}

export function readPetBehavior() {
  try {
    const saved = JSON.parse(localStorage.getItem(behaviorKey));
    const stayInPlace = Boolean(saved?.stayInPlace);
    const followMouse = stayInPlace ? false : (saved?.followMouse === undefined ? true : Boolean(saved.followMouse));
    return {stayInPlace, followMouse};
  } catch {
    return {stayInPlace: false, followMouse: true};
  }
}

export function writePetBehavior(mode = {}) {
  const stayInPlace = Boolean(mode?.stayInPlace);
  const followMouse = stayInPlace ? false : (mode?.followMouse === undefined ? true : Boolean(mode.followMouse));
  const next = {stayInPlace, followMouse};
  try {
    localStorage.setItem(behaviorKey, JSON.stringify(next));
  } catch {}
  return next;
}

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

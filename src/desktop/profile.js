import {clamp} from '../engine/math.js';
import {BALL_TYPES} from '../lan/balls.js';
import {buildControlPoints, zoneFromControls} from './play-zone.js';
import {buildPersonality, loadSavedProfile, presetForAnimal} from '../lan/onboarding.js';

import {desktopTraits} from './traits.js';

export const desktopProfileKey = 'TerryPet.desktop.profile.v1';
export const rosterKey = 'TerryPet.desktop.roster.v1';
export const maxDesktopPets = 10;
export const defaultDesktopAnimal = 'siamese';
export const profileKey = id => id === 'main' ? desktopProfileKey : `${desktopProfileKey}.${id}`;
export const behaviorKey = 'TerryPet.desktop.behavior.v1';
export const ballTypeKey = 'TerryPet.desktop.ball.v1';
export const playZoneKey = 'TerryPet.desktop.zone.v1';
export const sessionStateKey = id => `TerryPet.desktop.state.v1:${String(id || 'main')}`;

const RESTORABLE_ACTIVITIES = new Set(['rest', 'wander', 'mouse']);
const RESTORABLE_MODES = new Set(['follow', 'sit', 'sleep']);

export function readPetSessionState(id = 'main') {
  try {
    const saved = JSON.parse(localStorage.getItem(sessionStateKey(id)));
    if (!saved || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)) return null;
    return {
      x: saved.x,
      y: saved.y,
      yaw: Number.isFinite(saved.yaw) ? saved.yaw : null,
      activity: RESTORABLE_ACTIVITIES.has(saved.activity) ? saved.activity : 'rest',
      mode: RESTORABLE_MODES.has(saved.mode) ? saved.mode : 'follow',
      napping: Boolean(saved.napping),
      ballX: Number.isFinite(saved.ballX) ? saved.ballX : null,
      ballY: Number.isFinite(saved.ballY) ? saved.ballY : null,
      savedAt: Number.isFinite(saved.savedAt) ? saved.savedAt : 0
    };
  } catch {
    return null;
  }
}

export function writePetSessionState(id = 'main', state = {}) {
  if (!Number.isFinite(state?.x) || !Number.isFinite(state?.y)) return null;
  const next = {
    x: Math.round(state.x),
    y: Math.round(state.y),
    yaw: Number.isFinite(state.yaw) ? Number(state.yaw.toFixed(4)) : 0,
    activity: RESTORABLE_ACTIVITIES.has(state.activity) ? state.activity : 'rest',
    mode: RESTORABLE_MODES.has(state.mode) ? state.mode : 'follow',
    napping: Boolean(state.napping),
    ...(Number.isFinite(state.ballX) && Number.isFinite(state.ballY)
      ? {ballX: Math.round(state.ballX), ballY: Math.round(state.ballY)} : {}),
    savedAt: Date.now()
  };
  try {
    localStorage.setItem(sessionStateKey(id), JSON.stringify(next));
  } catch {}
  return next;
}

const validPoints = list => Array.isArray(list) && list.length >= 3 &&
  list.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y));

export function readPlayZoneState() {
  try {
    const saved = JSON.parse(localStorage.getItem(playZoneKey));
    if (validPoints(saved?.controls)) {
      const polygon = validPoints(saved?.polygon) ? saved.polygon : zoneFromControls(saved.controls);
      return {controls: saved.controls, polygon, enabled: saved.enabled !== false};
    }
    if (validPoints(saved?.polygon)) {
      const controls = buildControlPoints(saved.polygon, {minSpan: 1}) ?? saved.polygon;
      return {controls, polygon: saved.polygon, enabled: saved.enabled !== false};
    }
    if (validPoints(saved)) {
      const controls = buildControlPoints(saved, {minSpan: 1}) ?? saved;
      return {controls, polygon: saved, enabled: true};
    }
  } catch {}
  return null;
}

export function readPlayZone() {
  const state = readPlayZoneState();
  return state?.enabled ? state.polygon : null;
}

export function readPlayZoneControls() {
  return readPlayZoneState()?.controls ?? null;
}

export function writePlayZone(poly, controls = null, enabled = true) {
  try {
    if (validPoints(controls)) {
      const polygon = validPoints(poly) ? poly : zoneFromControls(controls);
      const active = Boolean(enabled);
      localStorage.setItem(playZoneKey, JSON.stringify({controls, polygon, enabled: active}));
      return active ? polygon : null;
    }
    if (validPoints(poly)) {
      const active = Boolean(enabled);
      const derived = buildControlPoints(poly, {minSpan: 1}) ?? poly;
      localStorage.setItem(playZoneKey, JSON.stringify({controls: derived, polygon: poly, enabled: active}));
      return active ? poly : null;
    }
    localStorage.removeItem(playZoneKey);
  } catch {}
  return null;
}

export function setPlayZoneEnabled(enabled) {
  const state = readPlayZoneState();
  if (!state) return null;
  return writePlayZone(state.polygon, state.controls, Boolean(enabled));
}

export const DESKTOP_BALL_TYPES = ['yarn', 'soccer', 'tennis', 'baseball', 'bouncy'];

export function randomDesktopBall(rng = Math.random) {
  const idx = Math.min(DESKTOP_BALL_TYPES.length - 1, Math.max(0, Math.floor(rng() * DESKTOP_BALL_TYPES.length)));
  const ballType = DESKTOP_BALL_TYPES[idx];
  const colorIdx = ballType === 'bouncy' ? Math.min(4, Math.max(0, Math.floor(rng() * 5))) : 0;
  return {ballType, colorIdx, visible: true};
}

export function readDesktopBall() {
  try {
    const saved = JSON.parse(localStorage.getItem(ballTypeKey));
    const ballType = BALL_TYPES[saved?.ballType] ? saved.ballType : 'yarn';
    const colorIdx = Number.isInteger(saved?.colorIdx) ? saved.colorIdx : 0;
    const visible = saved?.visible !== false;
    return {ballType, colorIdx, visible};
  } catch {
    return {ballType: 'yarn', colorIdx: 0, visible: true};
  }
}

export function writeDesktopBall(spec = {}) {
  const ballType = BALL_TYPES[spec?.ballType] ? spec.ballType : 'yarn';
  const colorIdx = Number.isInteger(spec?.colorIdx) ? ((spec.colorIdx % 5) + 5) % 5 : 0;
  const visible = spec?.visible !== false;
  const next = {ballType, colorIdx, visible};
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
        anticPercent: Number.isFinite(roster.anticPercent) ? clamp(roster.anticPercent, 0, 500) : 100,
        outlinePercent: Number.isFinite(roster.outlinePercent) ? clamp(roster.outlinePercent, 0, 200) : 100,
        size: Number.isFinite(size) ? clamp(size, 70, 140) : 100
      };
    }
  } catch {}
  return {pets: [{id: 'main'}], enabled: ['main'], size: 100, anticPercent: 100, outlinePercent: 100};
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

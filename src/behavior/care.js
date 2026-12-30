import {clamp} from '../engine/math.js';

export const CARE_STORAGE_PREFIX = 'TerryPet.care.v1:';
const MAX_PREF = 0.08;
const OFFLINE_HUNGER_FLOOR = 0.18;
const AFFINITY_FLOOR = 0.15;
const requestKey = 'TerryPet.foodRequestQuietUntil.v1';

const RESULT_DELTAS = {
  contact: 0.012,
  explored: 0.008,
  greeted: 0.010,
  woke: 0.005,
  fed: 0.012
};

export function careKey(petId = 'default') {
  return CARE_STORAGE_PREFIX + String(petId || 'default');
}

function defaultState(nowMs) {
  return {
    hunger: 0.78,
    energy: 0.85,
    affinity: 0.25,
    preferences: {},
    updatedAt: nowMs
  };
}

function sanitize(raw, nowMs) {
  const base = defaultState(nowMs);
  if (!raw || typeof raw !== 'object') return base;
  const preferences = {};
  if (raw.preferences && typeof raw.preferences === 'object') {
    for (const [k, v] of Object.entries(raw.preferences)) {
      if (Number.isFinite(v) && Math.abs(v) >= 0.0005) {
        preferences[k] = clamp(v, -MAX_PREF, MAX_PREF);
      }
    }
  }
  return {
    hunger: Number.isFinite(raw.hunger) ? clamp(raw.hunger, 0, 1) : base.hunger,
    energy: Number.isFinite(raw.energy) ? clamp(raw.energy, 0, 1) : base.energy,
    affinity: Number.isFinite(raw.affinity) ? clamp(raw.affinity, 0, 1) : base.affinity,
    preferences,
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : nowMs
  };
}

// Persistent per-pet care state (hunger, energy, affinity) and learned intent preferences.
// Stored separately from personality/ability profiles; implements the createBrain(memory) contract.
export function createCareStore(petId = 'default', {
  storage = typeof localStorage !== 'undefined' ? localStorage : null,
  now = () => Date.now()
} = {}) {
  const key = careKey(petId);
  const bodyOf = target => JSON.stringify([target.hunger, target.energy, target.affinity, target.preferences ?? {}]);
  let lastSavedBody = null;
  let state = load();
  let saveTimer = 0;
  let lastRecordSaveAt = -Infinity;

  function load() {
    const t = now();
    if (!storage) return defaultState(t);
    try {
      const raw = storage.getItem(key);
      if (!raw) return defaultState(t);
      lastSavedBody = bodyOf(JSON.parse(raw));
      const parsed = sanitize(JSON.parse(raw), t);
      applyElapsed(parsed, t);
      return parsed;
    } catch {
      return defaultState(t);
    }
  }

  function applyElapsed(target, nowMs) {
    const elapsed = clamp((nowMs - target.updatedAt) / 1000, 0, 7 * 86400);
    if (elapsed <= 1) {
      target.updatedAt = nowMs;
      return;
    }
    // Offline recovery: energy restores smoothly, hunger eases toward a gentle floor,
    // and learned preference biases gradually decay so core personality stays intact.
    target.energy = clamp(target.energy + elapsed / (3600 * 3), 0, 1);
    if (target.hunger > OFFLINE_HUNGER_FLOOR) {
      target.hunger = Math.max(OFFLINE_HUNGER_FLOOR, target.hunger - elapsed / (3600 * 8));
    }
    if (elapsed > 86400 * 2 && target.affinity > AFFINITY_FLOOR) {
      const extraDays = (elapsed - 86400 * 2) / 86400;
      target.affinity = Math.max(AFFINITY_FLOOR, target.affinity - extraDays * 0.015);
    }
    const prefDecay = Math.exp(-elapsed / (86400 * 5));
    for (const intent of Object.keys(target.preferences)) {
      const next = target.preferences[intent] * prefDecay;
      if (Math.abs(next) < 0.0005) delete target.preferences[intent];
      else target.preferences[intent] = clamp(next, -MAX_PREF, MAX_PREF);
    }
    target.updatedAt = nowMs;
  }

  function save() {
    saveTimer = 0;
    if (!storage) return;
    // Only touch updatedAt (and write) when persisted fields actually changed.
    // Offline decay relies on updatedAt marking the last real persisted change.
    const body = bodyOf(state);
    if (body === lastSavedBody) return;
    state.updatedAt = now();
    try {
      storage.setItem(key, JSON.stringify(state));
      lastSavedBody = body;
    } catch {}
  }

  function syncTime() {
    applyElapsed(state, now());
    save();
    return snapshot();
  }

  function advance(dt, {resting = false, playing = false, active = false} = {}) {
    if (dt <= 0) return;
    const hungerRate = resting ? 1 / (3600 * 10) : playing ? 1 / (3600 * 3.5) : 1 / (3600 * 6);
    state.hunger = clamp(state.hunger - dt * hungerRate, 0, 1);
    if (resting) {
      state.energy = clamp(state.energy + dt / 900, 0, 1);
    } else if (playing) {
      state.energy = clamp(state.energy - dt / 2400, 0, 1);
    } else if (active) {
      state.energy = clamp(state.energy - dt / 5400, 0, 1);
    } else {
      state.energy = clamp(state.energy + dt / 3600, 0, 1);
    }
    saveTimer += dt;
    if (saveTimer >= 15) save();
  }

  function consume(amount, fraction) {
    state.hunger = clamp(state.hunger + amount, 0, 1);
    state.energy = clamp(state.energy + 0.08 * fraction, 0, 1);
    state.affinity = clamp(state.affinity + 0.04 * fraction, 0, 1);
  }

  function feed(amount = 0.42) {
    consume(amount, 1);
    save();
    return snapshot();
  }

  function eatFromBowl(fraction) {
    consume(0.45 * fraction, fraction);
  }

  function pet(dt, {accompanying = false} = {}) {
    if (dt <= 0) return;
    state.affinity = clamp(state.affinity + dt * 0.006, 0, 1);
    if (accompanying) {
      reinforce('accompany', dt * 0.002, false);
    }
    saveTimer += dt;
    if (saveTimer >= 5) save();
  }

  function reinforce(intent, delta, persist = true) {
    if (!intent || intent === 'idle' || !Number.isFinite(delta) || delta === 0) return;
    const next = clamp((state.preferences[intent] ?? 0) + delta, -MAX_PREF, MAX_PREF);
    if (Math.abs(next) < 0.0005) delete state.preferences[intent];
    else state.preferences[intent] = next;
    if (persist) save();
  }

  function preference(intent) {
    return clamp(state.preferences[intent] ?? 0, -MAX_PREF, MAX_PREF);
  }

  function record({intent, result}) {
    if (!intent || intent === 'idle') return;
    const delta = RESULT_DELTAS[result];
    if (!delta) return;
    reinforce(intent, delta, false);
    if (result === 'contact') state.affinity = clamp(state.affinity + 0.004, 0, 1);
    // Burst outcomes stay in memory and ride the next periodic save; at most one
    // immediate write per second instead of one per interaction event.
    if (now() - lastRecordSaveAt >= 1000) {
      lastRecordSaveAt = now();
      save();
    }
  }

  function snapshot() {
    return {
      hunger: state.hunger,
      energy: state.energy,
      affinity: state.affinity,
      preferences: {...state.preferences},
      updatedAt: state.updatedAt
    };
  }

  return {
    advance, feed, eatFromBowl, pet, syncTime, save, reinforce, preference, record, snapshot,
    muteFoodRequests(seconds) {
      try { storage?.setItem(requestKey, String(now() + seconds * 1000)); } catch {}
    },
    get foodRequestMuted() {
      try { return Number(storage?.getItem(requestKey)) > now(); } catch { return false; }
    },
    get hunger() { return state.hunger; },
    get energy() { return state.energy; },
    get affinity() { return state.affinity; },
    get hungry() { return state.hunger < 0.35; }
  };
}

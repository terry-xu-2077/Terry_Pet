import {clamp} from '../engine/math.js';

// Each observer owns its record. Windows never read-modify-write another pet's data.
export function createRelationships(owner, storage = null, now = Date.now) {
  const key = 'TerryPet.relationships.v1:' + owner;
  const records = new Map();
  let safeUntil = 0;
  try {
    const saved = JSON.parse(storage?.getItem(key) ?? 'null');
    const stamp = now();
    if (Number.isFinite(saved?.safeUntil)) safeUntil = Math.min(stamp + 20000, saved.safeUntil);
    if (Array.isArray(saved?.pairs)) for (const pair of saved.pairs) {
      if (!Array.isArray(pair)) continue;
      const [id, state] = pair;
      if (typeof id !== 'string' || !state) continue;
      const record = {};
      for (const field of ['familiarity','affection','fear','interest']) {
        record[field] = Number.isFinite(state[field]) ? clamp(state[field]) : 0;
      }
      records.set(id, record);
    }
  } catch { /* A corrupt or unavailable store must not stop simulation. */ }

  function read(id) {
    return records.get(id) ?? {familiarity:0, affection:0, fear:0, interest:0};
  }

  function record(id, result) {
    const previous = read(id);
    const next = {...previous};
    if (result === 'fled') {
      next.fear = clamp(next.fear + 0.16);
      safeUntil = now() + 20000;
    } else if (result === 'pass' || result === 'company') {
      next.familiarity = clamp(next.familiarity + 0.035);
      next.fear = clamp(next.fear - 0.045);
      if (result === 'company') next.affection = clamp(next.affection + 0.05);
    } else if (result === 'pursued') next.interest = clamp(next.interest + 0.03);
    else return;
    records.delete(id);
    records.set(id, next);
    if (records.size > 128) records.delete(records.keys().next().value);
    try {
      storage?.setItem(key, JSON.stringify({pairs:[...records], safeUntil}));
    } catch { /* Keep using in-memory relationships. */ }
  }

  return {read, record, remaining:() => clamp((safeUntil - now()) / 1000, 0, 20)};
}

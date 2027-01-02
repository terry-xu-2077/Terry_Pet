import {furnitureAntics} from './furniture.js';
import {antics, defaultChanceMultiplier} from './catalog.js';
import {behaviorGraph, compileGraph} from '../graph.js';
import {defaultGraph} from '../graph-catalog.js';
export {antics, hamsterHoldRange} from './catalog.js';

export const journalKey = 'TerryPet.desktop.antics.v1';
const maxLease = Math.max(...Object.values(antics).map(a => a.duration))*1000 + 3000;
const empty = () => ({version:1, events:{}, recent:[]});
const validCount = value => Number.isSafeInteger(value) && value >= 0;
const stat = (old, at) => ({count:(validCount(old?.count) ? old.count : 0) + 1,
  firstAt:Number.isFinite(old?.firstAt) ? old.firstAt : at, lastAt:at});

export function historyForPet(history, petId) {
  const rows = [];
  for (const [id, event] of Object.entries(history.events)) {
    if (!Object.hasOwn(antics,id)) continue;
    const groups = Object.values(event?.groups ?? {}).filter(g => validCount(g?.count) &&
      Array.isArray(g.participants) && g.participants.some(p => p?.id === petId) && Number.isFinite(g.lastAt));
    if (!groups.length) continue;
    const last = groups.reduce((a,b) => a.lastAt > b.lastAt ? a : b);
    rows.push({id, name:antics[id].name, count:groups.reduce((sum,g) => sum + g.count,0),
      lastAt:last.lastAt, partners:last.participants.filter(p => p?.id && p.id !== petId)});
  }
  return rows.sort((a,b) => b.lastAt - a.lastAt);
}

// Explicit rehearsals are independent of the user's automatic behavior settings.
export function rehearsalJournal(options) {
  return createJournal({...options,graph:compileGraph(defaultGraph())});
}

// Desktop windows share this short lease. Only the initiating controller commits.
// Labs have their own in-memory journal and simulation clock.
export function createJournal({storage, now = Date.now, random = Math.random, percent = () => 100, parameters = pet => pet, graph = behaviorGraph, graphForPet = () => graph, takeTrigger = () => false} = {}) {
  let memory = empty();
  function read() {
    if (!storage) return memory;
    try {
      const raw = storage.getItem(journalKey);
      const data = raw && JSON.parse(raw);
      if (data?.version === 1 && data.events && typeof data.events === 'object' &&
          !Array.isArray(data.events) && Array.isArray(data.recent)) memory = data;
    } catch { /* Keep session progress if storage is denied or malformed. */ }
    return memory;
  }
  function save(data) {
    memory = data;
    try { storage?.setItem(journalKey, JSON.stringify(data)); }
    catch { storage = null; }
  }
  function begin(id, pets, {invited=false,duration}={}) {
    const spec = antics[id];
    if (!Object.hasOwn(antics,id) || spec.retired || !pets.length || !pets.every(p => p?.pet_id && p.species)) return null;
    const participants = pets.map(p => ({id:p.pet_id, species:p.species}));
    const group = JSON.stringify(participants.map(p => p.id));
    function record(data) {
      const at = now(), old = data.events[id];
      const groups = {...old?.groups};
      groups[group] = {...stat(groups[group], at), participants};
      data.events[id] = {...stat(old, at), groups};
      data.recent = [...data.recent.slice(-63), {id, at, participants}];
    }
    if (invited && Object.hasOwn(furnitureAntics,id)) {
      // Manual visits run independently of random-event reservations.
      let pending = true;
      return {
        complete() {
          if (!pending) return false;
          pending = false;
          const data = read();
          record(data);
          save(data);
          return true;
        },
        cancel() { pending = false; return false; }
      };
    }
    const data = read(), start = now();
    if (data.lease?.until > start && data.lease.until <= start + maxLease) return null;
    const recent = data.recent.at(-1);
    const event = data.events[id];
    const previous = event?.groups?.[group];
    const cooled = (at, ms) => !Number.isFinite(at) || start < at || start - at >= ms;
    const rule = graphForPet(pets[0].species).evaluate(id, parameters(pets[0]));
    if (!rule || (rule.driver && !takeTrigger(pets[0],id)) || !cooled(recent?.at, 60000) || !cooled(pets.length > 1 ? previous?.lastAt : event?.lastAt, rule.seconds * 1000)) return null;
    const learned = previous && pets.length > 1 ? 0.25 : 1;
    const chance = Math.min(1, rule.probability * learned * defaultChanceMultiplier * percent() / 100);
    if (!(chance > 0) || random() >= chance) return null;
    const token = globalThis.crypto?.randomUUID?.() ?? String(start) + '-' + Math.random();
    data.lease = {token, until:start + Math.max(6000, Math.min(duration ?? spec.duration,spec.duration)*1000 + 3000)};
    save(data);
    function settle(completed) {
      const current = read();
      if (current.lease?.token !== token) return false;
      delete current.lease;
      if (completed) record(current);
      save(current);
      return completed;
    }
    return {complete:() => settle(true), cancel:() => settle(false)};
  }
  function snapshot() {
    const {version, events, recent} = read();
    return structuredClone({version, events, recent});
  }
  return {begin, snapshot};
}

import {furnitureAntics} from './furniture.js';

export const hamsterHoldRange = [30,120];
const defaultChanceMultiplier = 10;

// IDs are save data. Display names can change without losing progress.
export const antics = {
  ...furnitureAntics,
  cheekPouch:    {name:'嘴里藏了谁', chance:0.12, minutes:4, duration:hamsterHoldRange[1]+2.9},
  fireYawn:      {name:'哈欠喷火了', chance:0.50/defaultChanceMultiplier, minutes:3, duration:3.1},
  typingOverload:{name:'打字过载', chance:0.12, minutes:8, duration:2.45},
  rebound:       {name:'自食其果', chance:0.05, minutes:3, duration:1.28},
  yarnSnag:      {name:'毛线缠身', chance:0.03, minutes:8, duration:2.14},
  airBump:       {name:'空中相撞', chance:0.03, minutes:8, duration:1.52},
  frogPerch:     {name:'青蛙落在鸭子头顶', chance:0.01, minutes:15, duration:2.10},
  tongueKnot:    {name:'双蛙舌头打结', chance:0.03, minutes:8, duration:1.76},
  duckDomino:    {name:'鸭群连环追尾', chance:0.05, minutes:3, duration:1.94},
  bowling:       {name:'仓鼠保龄球', chance:0.01, minutes:15, duration:1.62},
  duckRide:      {name:'猫咪搭鸭子便车', chance:0.01, minutes:15, duration:2.25},
  catRide:       {name:'仓鼠骑猫', chance:0.01, minutes:15, duration:2.48},
  frogBoost:     {name:'青蛙借力跳', chance:0.03, minutes:8, duration:1.68},
  catBalance:    {name:'猫咪踩球杂耍', species:'猫', chance:0.03, minutes:8, duration:1.96},
  duckBalance:   {name:'鸭子踩球拍翅', retired:true, species:'鸭', chance:0.03, minutes:8, duration:1.96},
  hamsterWheel:  {name:'仓鼠把球当跑轮', retired:true, species:'仓鼠', chance:0.03, minutes:8, duration:1.78},
  stickyBall:    {name:'青蛙被球拖着跑', species:'青蛙', chance:0.03, minutes:8, duration:1.18},
  skid:          {name:'扑空急刹车', chance:0.05, minutes:3, duration:0.78},
  rollingHamster:{name:'青蛙追错了球', species:'青蛙', chance:0.01, minutes:15, duration:1.20},
  tailHunt:      {name:'尾巴尖上的猎物', species:'青蛙', chance:0.005, minutes:120, duration:1.58}
};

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

// Desktop windows share this short lease. Only the initiating controller commits.
// Labs have their own in-memory journal and simulation clock.
export function createJournal({storage, now = Date.now, random = Math.random, percent = () => 100} = {}) {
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
    if (!cooled(recent?.at, 60000) || !cooled(pets.length > 1 ? previous?.lastAt : event?.lastAt, spec.minutes * 60000)) return null;
    const learned = previous && pets.length > 1 ? 0.25 : 1;
    const chance = Math.min(1, spec.chance * learned * defaultChanceMultiplier * percent() / 100);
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

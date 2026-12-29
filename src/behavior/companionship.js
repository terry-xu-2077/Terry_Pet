import {createCatMouse} from './cat-mouse.js';
import {clamp, wrapAngle} from '../engine/math.js';
import {instincts} from '../ecology/species.js';
import {createChaseSweat} from '../engine/render/chase-sweat.js';
import {createObserver} from '../ecology/world.js';
import {petClearance} from '../playground/social.js';

const durations = {observe:1.65, pursue:2.6, retreat:1.35, trail:6, settle:3.5, answer:1.3};
export const companionIntents = Object.keys(durations);

function escapePoint(actor, peer, species, scale, bounds) {
  const away = Math.atan2(actor.x - peer.x, actor.y - peer.y);
  const frog = species === '青蛙';
  const length = (frog ? 102 : 205) * scale;
  const start = Math.hypot(actor.x - peer.x, actor.y - peer.y);
  let best, score = 0;
  // A frog tends to leave the line of approach. At a boundary try the other side.
  for (const offset of (frog ? [1.14,-1.14,0] : [0,0.85,-0.85,1.52,-1.52])) {
    const p = bounds(actor.x + length * Math.sin(away + offset), actor.y + length * Math.cos(away + offset));
    const step = Math.hypot(p.x - actor.x, p.y - actor.y);
    const gain = Math.hypot(p.x - peer.x, p.y - peer.y) - start;
    const value = gain + step * 0.4;
    if (gain < 5 * scale || step < 35 * scale) continue;
    if (frog && step > length * 0.8) return p;
    if (value > score) { best = p; score = value; }
  }
  return best;
}

function trailPoint(job, actor, subject, scale) {
  const {peer} = subject;
  const gap = petClearance(scale, peer) + 23 * scale;
  const path = job.path;
  const last = path.at(-1);
  if (!last || Math.hypot(last.x - peer.x, last.y - peer.y) > 12 * scale) {
    path.push({x:peer.x, y:peer.y});
    if (path.length > 36) path.shift();
  }
  // Walk the leader's path backwards instead of cutting across each corner.
  let remaining = gap, end = peer;
  for (let i = path.length - 1; i >= -1; i--) {
    const start = i < 0 ? actor : path[i];
    const length = Math.hypot(start.x - end.x, start.y - end.y);
    if (length > remaining) return {x:end.x + (start.x - end.x) * remaining / length,
      y:end.y + (start.y - end.y) * remaining / length};
    remaining -= length;
    end = start;
  }
  return null;
}

export function createCompanionship(id, {storage = null, catMouse = false} = {}) {
  const observer = createObserver(id, storage);
  const chase = catMouse ? createCatMouse(id, observer) : null;
  const sweat = createChaseSweat();
  let view, job, quietUntil = 0;
  let options = {};
  const cooldown = new Map();

  function finish(reason, interrupted = false) {
    if (!job) return;
    const {time} = view;
    const {intent, target, since} = job;
    const experienced = !interrupted && (time - since >= 0.45 || reason === 'safe');
    let result = null;
    if (experienced) {
      if (intent === 'retreat') result = 'fled';
      if (intent === 'pursue') result = 'pursued';
      if (intent === 'observe' && job.sawMotion && !job.alarmed) result = 'pass';
      if (intent === 'settle' && job.together >= 1.2) result = 'company';
    }
    observer.finish(time, target, result, reason);
    if (result === 'fled') {
      view.protected = true;
      if (view.species === '仓鼠' && job.species === '猫') chase?.rememberThreat(target, job.subject.peer);
    }
    quietUntil = time + (interrupted ? 1 : 4);
    cooldown.set(target, time + (intent === 'pursue' || intent === 'retreat' ? 24 : 12));
    job = null;
  }

  function prepare(facts) {
    const {time, actor, peers, species, scale, traits, bounds, available, energy = 1, shelter, sheltered = false, activityRate = 1} = facts;
    view = observer.sample(time, actor, peers, species, scale, available);
    options = {};
    const visible = view.visible;
    const round = chase?.prepare(facts, view);
    // Keep greetings for cats and stationary cat/duck pairs. Moving leaders use trail.
    const socialPeers = visible.filter(({peer}) =>
      (peer.species === '猫' && (species === '猫' || species === '鸭' && !peer.moving)) ||
      (species === '猫' && peer.species === '鸭' && peer.greeting_to != null)).map(s => s.peer);
    if (!available) {
      if (sheltered && job?.intent === 'retreat') finish('safe');
      else finish('interrupted', true);
      return {socialPeers, scores:{}};
    }
    for (const [key, until] of cooldown) if (time >= until) cooldown.delete(key);
    const current = job && visible.find(s => s.id === job.target && s.peer.species === job.species);
    if (job) {
      const {intent, since, destination} = job;
      const elapsed = time - since;
      const lost = !current && view.lastSeen?.id === job.target &&
        peers.some(p => p.pet_id === job.target && p.hidden);
      if (elapsed >= durations[intent]) finish('timeout');
      else if (intent === 'retreat') {
        if (Math.hypot(actor.x - destination.x, actor.y - destination.y) < 16 * scale) finish('safe');
      } else if (intent === 'answer') {
        if (peers.some(p => p.vocal && p.pet_id === job.target)) finish('overlap', true);
        else options.answer = {score:0.55, subject:job.subject};
      } else if (!current && !lost) finish('gone', true);
      else if (lost) {
        options[intent] = {score:0.44, subject:{id:job.target, peer:view.lastSeen}, searching:true};
      } else if (current) {
        const {peer, distance} = current;
        if (intent === 'pursue' && (distance < 127 || distance > 435 || peer.protected || !peer.available ||
            actor.runTired || Math.hypot(actor.x - job.x, actor.y - job.y) > 310 * scale)) finish('distance');
        else if (intent === 'trail' && (!peer.available || distance > 510 || peer.following === id)) finish('separated');
        else if (intent === 'settle' && (peer.moving || distance > 210)) finish('separated');
        else options[intent] = {score:intent === 'observe' ? 0.43 : 0.54, subject:current};
      }
      if (job?.intent === 'retreat') options.retreat = {score:0.8, subject:job.subject, destination};
    }
    const self = instincts[species];
    const shy = traits.shyness ?? 0.35, curious = traits.curiosity ?? 0.5;
    const energetic = energy > 0.38 && !actor.runTired && (actor.runFatigue ?? 0) < 0.6;
    const offer = (intent, score, subject, extra) => {
      if (score > (options[intent]?.score ?? 0)) options[intent] = {score, subject, ...extra};
    };
    if (view.call && (!job || job.intent === 'observe') && time >= quietUntil) {
      const {direction, id:source} = view.call;
      const peer = {species:'青蛙', x:actor.x + scale * 80 * Math.sin(direction),
        y:actor.y + scale * 80 * Math.cos(direction)};
      offer('answer', 0.49 + 0.12 * (traits.talkative ?? 0.5), {id:source, peer});
    }
    const occupied = visible.some(s => s.peer.pursuing);
    // Only follow a lower-ranked duck. The largest such ID is the previous link.
    const leader = visible.filter(s => s.peer.species === '鸭' && s.id < id && s.peer.available)
      .sort((a,b) => a.id < b.id ? 1 : -1)[0];
    for (const s of visible) {
      const {peer, distance, relationship:r, speed, closing, miss} = s;
      const other = instincts[peer.species];
      const looming = closing > 30 && miss < 83 && closing > speed * 0.48;
      const danger = other && (other.size > self.size * 1.15 || species === '仓鼠' && peer.species === '仓鼠');
      const alertRange = 98 + 68 * self.vigilance + 52 * shy + 50 * r.fear - 34 * r.familiarity;
      const pair = chase && ((species === '猫' && peer.species === '仓鼠') ||
        (species === '仓鼠' && peer.species === '猫'));
      if (pair && (chase.active || chase.cautiousOf === s.id)) continue;
      if (!round && peer.windup !== 'stalk' && danger && looming && distance < alertRange && !view.protected &&
          job?.intent !== 'retreat' && (self.vigilance > 0.6 || speed > 120)) {
        const nearShelter = shelter && Math.hypot(shelter.x - actor.x,shelter.y - actor.y) < 230 * scale &&
          Math.hypot(shelter.x - peer.x,shelter.y - peer.y) > (distance + 45) * scale;
        const destination = nearShelter ? shelter : escapePoint(actor, peer, species, scale, bounds);
        if (destination) offer('retreat', 0.78 + shy * 0.12, s, {destination});
      }
      const tracking = job?.intent === 'observe' && job.target === s.id;
      if ((job && !tracking) || time < quietUntil || cooldown.has(s.id)) continue;
      if (!tracking && (actor.speed ?? 0) < 65 * scale && (speed > 12 || distance < 210) &&
          !(species === '青蛙' && peer.vocal)) {
        offer('observe', 0.26 + 0.14 * curious + 0.05 * r.interest, s);
      }
      if (!other) continue;
      if (!pair && self.hunting && other.size < 0.35 && peer.available && !peer.protected &&
          speed >= 70 && distance > 150 && distance < 385 && !occupied && energetic) {
        const otherHunter = visible.some(o => o.peer.species === '猫' && o.peer.available && o.id < id &&
          Math.hypot(o.peer.x - peer.x,o.peer.y - peer.y) < distance * scale);
        if (!otherHunter) offer('pursue', 0.31 * activityRate + 0.32 * (traits.playful ?? 0.5) + 0.14 * curious -
          0.27 * (traits.lazy ?? 0.5) - 0.14 * r.familiarity, s);
      }
      if (self.flock > 0.5 && peer.available && speed > 12 && distance > 130 &&
          (leader ? leader.id === s.id : peer.species === '猫')) {
        offer('trail', 0.52 * activityRate + 0.12 * curious + 0.08 * r.affection, s);
      }
      if (!tracking && species === '猫' && peer.species === '猫' && !peer.moving && peer.available &&
          distance <= 180 && r.fear < 0.25) offer('settle', 0.42 + 0.12 * r.affection, s);
    }
    if (round) options[round.intent] = {...round, catMouse:true};
    return {socialPeers, scores:Object.fromEntries(Object.entries(options).map(([key,value]) => [key,value.score]))};
  }

  function advance(intent, actor, allowed) {
    const option = allowed && options[intent];
    const {time, scale} = view;
    if (option?.catMouse) {
      if (job) finish('switched', true);
      return chase.advance(intent, allowed);
    }
    if (chase?.active) chase.finish('distracted');
    if (!option) {
      finish('interrupted', true);
      return null;
    }
    const {subject, destination, searching} = option;
    const {peer} = subject;
    if (!job || job.intent !== intent || job.target !== subject.id) {
      if (job && (job.target !== subject.id || job.intent !== 'observe')) finish('switched', true);
      job = {intent, since:time, target:subject.id, species:peer.species, subject, destination,
        x:actor.x, y:actor.y, path:[], together:0};
    }
    if (!searching && intent !== 'retreat' && intent !== 'answer') observer.remember(time, subject);
    job.sawMotion ||= subject.speed > 12;
    job.alarmed ||= peer.pursuing === id;
    if (intent === 'settle') {
      job.togetherSince = peer.following === id ? job.togetherSince ?? time : null;
      job.together = job.togetherSince == null ? 0 : time - job.togetherSince;
    }
    const guide = {active:true, intent, face:peer, id:subject.id, elapsed:time - job.since};
    if (searching) return guide;
    if (intent === 'retreat') {
      guide.face = null;
      guide.target = destination;
      guide.pursuit = 1;
    } else if (intent === 'pursue' || intent === 'trail') {
      guide.target = trailPoint(job, actor, subject, scale);
      guide.pursuit = intent === 'pursue' || subject.distance > 260 ? 0.92 : 0.36;
    }
    return guide;
  }

  function applySweat(pose, enabled) {
    if (view) sweat(pose, view.time, view.pursuer, job?.intent === 'retreat' ? job.target : null, enabled);
  }

  function snapshot() {
    const round = chase?.snapshot();
    return {observer:id, round, intent:round?.intent ?? job?.intent, target:round?.target ?? job?.target, protected:view?.protected ?? false,
      visible:view?.visible.map(s => s.id) ?? [], lastResult:observer.lastResult};
  }
  return {prepare, advance, applySweat, snapshot, visiblePeers:() => view.visible.map(s => s.peer),
    safeRoute:goal => chase ? chase.safeRoute(goal) : goal,
    get cautious() { return chase?.cautiousOf != null; },
    get protected() { return Boolean(view?.protected); }};
}

export function applyAttention(pose, actor, species, encounter) {
  if (!durations[encounter.intent] || !encounter.face || !['idle','sit','walk'].includes(actor.clip)) return;
  const {face, elapsed:t} = encounter;
  const weight = clamp(t * 5) * clamp((durations[encounter.intent] - t) * 5);
  const turn = wrapAngle(Math.atan2(face.x - actor.x, face.y - actor.y) - actor.yaw);
  pose.head.yaw += clamp(turn, -0.4, 0.4) * weight;
  pose.head.roll += 0.10 * Math.sin(t * 3) * weight;
  if (species === '猫') {
    pose.earL.pitch -= 0.13 * weight;
    pose.earR.pitch -= 0.13 * weight;
    pose.tail.curlSide += Math.sin(t * 8) * 0.19 * weight;
  } else if (encounter.intent === 'answer') {
    const puff = Math.sin(Math.PI * clamp(t / durations.answer)) ** 2;
    pose.head.pitch -= puff * 0.22;
    pose.face.puff = pose.fx.croak = puff;
    pose.fx.phase = t / durations.answer;
  } else if (species === '鸭') pose.head.y += 2 * weight;
  else if (species === '仓鼠') pose.head.pitch += Math.sin(t * 21) * 0.045 * weight;
}

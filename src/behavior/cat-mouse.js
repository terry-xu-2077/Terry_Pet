import {clamp, smoothstep, wrapAngle} from '../engine/math.js';
import {peerId} from '../ecology/species.js';
import {rollPose} from '../animals/hamster/clips.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const bearing = (a, b) => Math.atan2(b.x - a.x, b.y - a.y);
const ahead = (p, yaw, step) => ({x:p.x + Math.sin(yaw)*step, y:p.y + Math.cos(yaw)*step});

// Choose a run with room to turn. Near an edge, prefer a long tangent to a short dead end.
function escape(actor, cat, bounds, scale, side, agility) {
  const away = bearing(cat, actor);
  let best, score = -Infinity;
  for (const turn of [0.35 + agility*0.45, 0, 1.35, -1.35, -0.65, 1.95, -1.95]) {
    const goal = ahead(actor, away + side*turn, 210*scale);
    const p = bounds(goal.x, goal.y);
    const value = distance(actor,p) + distance(cat,p)*0.48 - distance(p,goal)*0.5
      + (turn > 0 && turn < 1 ? 46*scale : 0);
    if (value > score) { best = p; score = value; }
  }
  return best;
}

function tumble(actor, yaw, turns, time) {
  const direction = Math.cos(yaw - actor.yaw) >= 0 ? 1 : -1;
  return {direction, yaw:wrapAngle(yaw + (direction < 0 ? Math.PI : 0)), turns,
    start:time, duration:0.32 + 0.37*turns};
}

// Each pet owns its half of the encounter. Only public signals cross a frame boundary.
export function createCatMouse(id, observer) {
  const interest = new Map(), cooldown = new Map();
  let job, candidate, current, lastTime, nextStrike = 0, nextRound = 0, serial = 0;
  let context, stalking, lastRound, guard, reaction;

  // Protection stops a new chase. This separate memory controls the hamster's own choices.
  function rememberThreat(target, last, hits = 0, side = 1) {
    const {time, traits, view} = context;
    const shy = traits.shyness ?? 0.4;
    const fear = view.visible.find(s => s.id === target)?.relationship.fear ?? 0;
    const stress = clamp(0.45*shy + 0.22*hits + 0.33*fear);
    nextRound = time + 20;
    view.protected = true;
    guard = {id:target, start:time, side, stress, seen:time, last:last && {x:last.x,y:last.y},
      watchUntil:time + 1.7 + 2.6*stress};
  }

  function vigilance() {
    const {time, actor, view, scale, bounds, traits} = context;
    const a = guard;
    const sight = view.visible.find(s => s.id === a.id && s.peer.species === '猫');
    if (sight) {
      a.last = {x:sight.peer.x, y:sight.peer.y};
      a.seen = time;
    }
    const recent = a.last && time-a.seen < 1.8;
    const d = recent ? distance(actor,a.last)/scale : Infinity;
    const closing = sight && sight.closing > 35 && sight.miss < 115;
    const strength = 1 - smoothstep(2 + 3*a.stress,20,time-a.start);
    a.radius = 130 + strength*(65 + a.stress*65);
    if (d < a.radius + (closing ? 55 : 0)) a.retreat = true;
    else if (!recent || (!closing && d > a.radius + 52)) a.retreat = false;
    if (a.retreat) {
      a.watchUntil = Math.max(a.watchUntil, time + 1.2 + a.stress);
      if (!a.turnAt || time >= a.turnAt || (a.goal && (distance(actor,a.goal) < 20*scale ||
          distance(a.goal,a.last) < d*scale))) {
        const p = escape(actor,a.last,bounds,scale,a.side,traits.agility ?? 0.5);
        // With no clear exit, stay low rather than running into the cat or a wall.
        a.goal = distance(p,a.last) > (d+12)*scale && distance(p,actor) > 20*scale ? p : null;
        a.turnAt = time + 0.38;
      }
    } else {
      a.goal = null;
      a.turnAt = 0;
    }
    if (time >= a.watchUntil) return;
    const target = a.goal;
    return {intent:'retreat', id:a.id, score:1.02, cautious:true, phase:target ? 'withdraw' : 'wary',
      target, face:target ? null : a.last, pursuit:d < 145 || closing ? 1 : 0,
      alert:Math.max(0.4,strength)*smoothstep(0,0.65,a.watchUntil-time)};
  }

  // Avoid cutting across the remembered cat's position even when resuming a normal walk.
  function safeRoute(goal) {
    if (!guard?.last || !guard.radius || !goal || context.time-guard.seen > 1.8) return goal;
    const {actor, scale, bounds} = context;
    const cat = guard.last;
    const d = distance(actor,cat);
    const radius = (guard.radius + 16)*scale;
    const yaw = bearing(actor,goal);
    const angle = wrapAngle(bearing(actor,cat)-yaw);
    const along = d*Math.cos(angle);
    if (along <= 0 || d > radius + 120*scale ||
        distance(ahead(actor,yaw,Math.min(along,distance(actor,goal))),cat) >= radius) return goal;
    const away = bearing(cat,actor);
    const side = Math.abs(angle) < 0.08 ? guard.side : Math.sign(angle);
    for (const turn of [side*1.32,-side*1.32,0]) {
      const dest = ahead(actor,away+turn,115*scale);
      const p = bounds(dest.x,dest.y);
      if (distance(actor,p) > 30*scale && distance(p,cat) > d+8*scale) return p;
    }
    return null;
  }
  function finish(reason) {
    if (!job) return;
    const {time} = context;
    const fled = job.intent === 'retreat';
    const experienced = time - job.start >= 0.45 || job.hits > 0 || job.hiddenAt != null;
    observer.finish(time, job.id, experienced ? (fled ? 'fled' : 'pursued') : null, reason);
    lastRound = {time, reason, target:job.id, hits:job.hits, misses:job.misses};
    if (fled) {
      rememberThreat(job.id, job.last, job.hits, job.side);
    } else {
      interest.delete(job.id);
      cooldown.set(job.id, time + 24);
      nextRound = time + 4;
    }
    job = null;
  }

  function prepare(facts, view) {
    const {actor, species, time, available, peers, traits, scale, energy} = facts;
    const dt = clamp(time - (lastTime ?? time), 0, 0.08);
    lastTime = time;
    context = {...facts, view, dt};
    candidate = stalking = reaction = null;
    if (guard && time >= nextRound) guard = null;
    if (guard) {
      view.protected = true;
      const plan = vigilance();
      if (available) candidate = plan;
      return candidate;
    }
    if (!available) {
      finish('interrupted');
      interest.clear();
      return;
    }
    if (time < nextRound) {
      interest.clear();
      return;
    }
    for (const [key,until] of cooldown) if (time >= until) cooldown.delete(key);
    if (species === '仓鼠') {
      // If two cats start on the same tick, agree on one pursuer before either can strike.
      current = peers.filter(p => p.pursuing === id && p.species === '猫' && !p.airborne &&
        (!job || peerId(p) === job.id)).sort((a,b) => peerId(a) < peerId(b) ? -1 : 1)[0];
      const relation = view.visible.find(s => s.id === view.pursuer)?.relationship;
      const alert = 210 + 65*(traits.shyness ?? 0.4) + 65*(relation?.fear ?? 0) - 48*(relation?.familiarity ?? 0);
      if (job || (current && !view.protected && distance(actor,current) < alert*scale)) {
        candidate = {intent:'retreat', id:job?.id ?? peerId(current), score:1.06};
      }
      return candidate;
    }
    if (species !== '猫') return;
    current = null;
    const visible = new Set();
    for (const s of view.visible) {
      const p = s.peer;
      if (p.species !== '仓鼠' || cooldown.has(s.id) || !p.available || (p.protected && p.fleeing_from !== id)) continue;
      visible.add(s.id);
      const m = interest.get(s.id) ?? {value:0, speed:0, yaw:p.yaw};
      const burst = s.speed > 65 && m.speed < 35;
      const turn = Math.abs(wrapAngle((p.yaw ?? 0) - (m.yaw ?? 0)));
      const drive = 0.65 + (traits.playful ?? 0.5)*0.55 + (traits.curiosity ?? 0.5)*0.35;
      const rolling = p.clip === 'roll' || p.clip === 'rollForward';
      const delta = s.speed < 9 && !rolling ? -0.42*dt : drive * (
        dt * (rolling ? 0.9 : s.speed > 65 ? 0.55 : 0.21) + (burst ? 0.34 : 0) +
        (s.speed > 40 ? Math.min(0.10,turn*0.1) : 0));
      m.value = clamp(m.value + delta);
      m.speed = s.speed;
      m.yaw = p.yaw;
      interest.set(s.id,m);
      if (job?.id === s.id) current = s;
      if (job || actor.runTired || energy < 0.38 || s.distance > 415 || s.distance < 52 ||
          s.speed < 12 || m.value < 0.42 || (actor.runFatigue ?? 0) > 0.65) continue;
      const rival = peers.some(o => o.species === '猫' && o.pursuing === s.id);
      if (rival) continue;
      if (m.value < 0.75) {
        if (s.distance > 150 && !candidate) candidate = {intent:'observe', id:s.id, score:0.52, subject:s};
        continue;
      }
      const score = 0.55 + m.value*0.19 + (traits.playful ?? 0.5)*0.18 - (traits.lazy ?? 0.5)*0.18 -
        s.relationship.familiarity*0.1;
      if (!candidate || score > candidate.score) candidate = {intent:'pursue', id:s.id, score, subject:s};
    }
    for (const [key,m] of interest) {
      if (!visible.has(key)) m.value = clamp(m.value - dt*0.65);
      if (!m.value) interest.delete(key);
    }
    if (job) candidate = {intent:'pursue', id:job.id, score:current ? 0.79 : 0.49};
    return candidate;
  }

  function evade(g) {
    const {actor, time, scale, bounds, shelter, traits} = context;
    const j = job;
    if (j.hiddenAt != null) {
      const nearby = context.view.visible.find(s => s.id === j.id && s.distance < 190);
      if (nearby) j.last = {x:nearby.peer.x,y:nearby.peer.y};
      if (!shelter || distance(shelter,j.box) > 16*scale || time-j.hiddenAt > (nearby ? 6 : 2.6)) return finish('safe');
      return {...g, hidden:true, phase:'hide'};
    }
    if (current) {
      j.last = {x:current.x, y:current.y};
      j.seen = time;
      const hit = current.swat;
      if (hit && hit.serial !== j.hit && time >= j.immune && distance(actor,current) < 96*scale) {
        j.hit = hit.serial;
        j.roll = tumble(actor, hit.yaw, hit.turns, time);
        j.immune = time + j.roll.duration + 0.9;
        j.goal = null;
        j.hits++;
      }
    }
    if (j.dazeUntil > time) return {...g, phase:'daze', shake:(j.dazeUntil-time)/0.27};
    if (j.roll) {
      const r = j.roll, q = clamp((time-r.start)/r.duration);
      if (q < 1) {
        const turns = r.turns * (1.35*q - 0.35*q*q);
        const step = (turns - (r.progress ?? 0))*92*scale;
        r.progress = turns;
        const dest = ahead(actor, r.yaw, r.direction*step);
        const move = bounds(dest.x,dest.y);
        // A glancing collision changes the trajectory without unwinding the somersault.
        if (distance(move,dest) > step*0.32 && step > 0) {
          if (Math.abs(move.x-dest.x) > step*0.2) r.yaw *= -1;
          if (Math.abs(move.y-dest.y) > step*0.2) r.yaw = wrapAngle(Math.PI-r.yaw);
        }
        return {...g, phase:r.direction > 0 ? 'rollForward' : 'roll', roll:r, turns, move, yaw:r.yaw};
      }
      j.roll = null;
      j.dazeUntil = time + 0.27;
      return {...g, phase:'daze', shake:1};
    }
    if (!current) {
      if (time-j.seen > 0.69) return finish('escaped');
      return {...g, phase:'lookBack', face:j.last};
    }
    if (g.elapsed > 20 || actor.runTired) return finish(actor.runTired ? 'tired' : 'timeout');
    if (shelter && distance(actor,shelter) < 35*scale) {
      j.hiddenAt = time;
      j.box = shelter;
      return {...g, hidden:true, phase:'hide'};
    }
    if (j.freeze) return {...g, phase:'freeze'};
    if (!j.goal || time >= j.turnAt || distance(actor,j.goal) < 30*scale) {
      const agility = traits.agility ?? 0.5;
      if (j.goal && ++j.bends % 3 === 0) j.side *= -1;
      const box = shelter && distance(actor,shelter) < 285*scale &&
        distance(j.last,shelter) > distance(actor,shelter);
      j.feint = !box && j.bends % 4 === 2 && distance(j.last,actor) < 200*scale;
      if (j.feint) {
        const dodge = ahead(actor,bearing(actor,j.last) + j.side*0.88,170*scale);
        j.goal = bounds(dodge.x,dodge.y);
      } else j.goal = box ? shelter : escape(actor,j.last,bounds,scale,j.side,agility);
      // On a long chase a timid hamster may try holding still after a close call.
      if (!box && j.bends >= 7 && (traits.shyness ?? 1 - (traits.curiosity ?? 0.5)) > 0.6) j.freeze = true;
      j.turnAt = time + 0.7 - 0.24*agility;
      if (!box && distance(actor,j.goal) < 24*scale) j.freeze = true;
    }
    return {...g, target:j.goal, pursuit:1, phase:j.feint ? 'feint' : 'escape'};
  }

  function pursue(g) {
    const {time, actor, scale, traits, peers, dt} = context;
    const j = job;
    const p = current?.peer;
    if (peers.some(o => o.species === '猫' && o.pursuing === j.id && peerId(o) < id)) return finish('yield');
    if (actor.runTired || g.elapsed >= 20) return finish(actor.runTired ? 'tired' : 'timeout');
    if (!p) {
      const other = peers.find(o => peerId(o) === j.id);
      if (!other || other.airborne || other.species !== '仓鼠') return finish('gone');
      if (other.protected && !other.hidden && other.fleeing_from !== id) return finish('safe');
      if (time-j.seen > 1.5 + (traits.curiosity ?? 0.5)) return finish(other.hidden ? 'hidden' : 'lost');
      j.attack = null;
      return {...g, phase:'search', face:j.last, pursuit:0.24,
        target:distance(actor,j.last) > 55*scale ? j.last : null};
    }
    const d = current.distance;
    const yaw = bearing(actor,p);
    const err = wrapAngle(yaw-actor.yaw);
    j.last = {x:p.x,y:p.y};
    j.seen = time;
    j.still = current.speed < 10 && !p.rolling ? j.still + dt : 0;
    if ((interest.get(j.id)?.value ?? 0) < 0.20 && !p.fleeing_from && !j.attack) return finish('bored');
    if (d > 480) return finish('distant');
    if (j.still > 1.15) return finish('still');
    if (g.elapsed < j.windup) return {...g, face:p, phase:'windup', wind:g.elapsed/j.windup};
    if (j.still > 0.28 && !j.attack) return {...g, face:p, phase:'watch'};
    if (!j.attack && (j.hits >= 3 || j.misses >= 3)) return finish(j.hits >= 3 ? 'limit' : 'missed');
    if (!j.attack && time >= nextStrike && !(time < j.waitUntil) && d < 139 && Math.abs(err) < 0.65 && !p.rolling) {
      const leap = d > 72;
      j.attack = {start:time, leap, yaw, side:err > 0, origin:{x:actor.x,y:actor.y},
        step:clamp(d - 40 + current.speed*0.19, 12, leap ? 144 : 54)};
    }
    if (j.attack) {
      const a = j.attack, q = (time-a.start)/(a.leap ? 0.48 : 0.36);
      if (q < 1) {
        const impact = a.leap ? 0.55 : 0.40;
        const dest = ahead(a.origin, a.yaw, a.step*scale*smoothstep(0,impact,q));
        const move = context.bounds(dest.x,dest.y);
        if (!a.checked && q >= impact) {
          a.checked = true;
          if (distance(move,p) <= 73*scale && Math.abs(wrapAngle(bearing(move,p)-a.yaw)) < 1.35) {
            j.hits++;
            a.signal = {serial:++serial, yaw:bearing(move,p), turns:a.leap ? (j.hits === 1 ? 2 : 3) : 1};
            nextStrike = time + 1.3 + a.signal.turns*0.38;
          } else {
            j.misses++;
            nextStrike = time + 0.6;
          }
        }
        return {...g, phase:a.leap ? 'pounce' : a.side ? 'pawLeft' : 'pawRight', attack:q, yaw:a.yaw,
          move, swat:a.signal};
      }
      j.attack = null;
    }
    if (p.rolling) return {...g, phase:'watch', face:p};
    const agility = traits.agility ?? 0.5;
    j.turn += wrapAngle((p.yaw ?? 0) - j.yaw);
    j.yaw = p.yaw ?? 0;
    if (Math.abs(j.turn) > Math.PI*1.8 && !j.waited) {
      j.waited = true;
      j.waitUntil = time + 0.48;
    }
    if (time < j.waitUntil) return {...g, phase:'ambush',face:p};
    const lead = (j.waited ? 0.28 : 0.07) + agility*0.16;
    return {...g, phase:j.waited ? 'cutoff' : 'chase', target:ahead(p,p.yaw ?? 0,current.speed*lead*scale),
      pursuit:time < nextStrike && d < 105 ? 0.38 : 0.78 + agility*0.17};
  }

  function advance(intent, allowed) {
    if (!allowed || !candidate || candidate.intent !== intent) return finish('distracted');
    const {time, traits, actor} = context;
    if (candidate.cautious) {
      reaction = {...candidate, active:true, catMouse:true, elapsed:time-guard.start,
        lookYaw:candidate.face && bearing(actor,candidate.face)};
      return reaction;
    }
    if (intent === 'observe') {
      stalking = candidate.id;
      const {peer} = candidate.subject;
      return {active:true, catMouse:true, intent, id:stalking, phase:'stalk', target:peer,
        face:peer, pursuit:0, elapsed:0.45};
    }
    if (!job) {
      const p = candidate.subject?.peer ?? current;
      job = {id:candidate.id, intent, start:time, seen:time, hits:0, misses:0, still:0, immune:0,
        yaw:p.yaw ?? 0, turn:0, bends:0, side:wrapAngle(bearing(p,actor)-(p.yaw ?? 0)) > 0 ? 1 : -1,
        windup:0.42 + (traits.lazy ?? 0.5)*0.43};
      current = candidate.subject ?? current;
    }
    const g = {active:true, catMouse:true, intent, id:job.id, elapsed:time-job.start};
    const result = intent === 'pursue' ? pursue(g) : evade(g);
    if (job) job.phase = result?.phase;
    return result;
  }
  function snapshot() {
    return {lastRound, interest:Object.fromEntries([...interest].map(([k,m]) => [k,m.value])),
      phase:stalking ? 'stalk' : job?.phase ?? reaction?.phase, hits:job?.hits ?? 0, misses:job?.misses ?? 0,
      cautiousOf:guard?.id, target:stalking ?? job?.id ?? reaction?.id,
      intent:stalking ? 'observe' : job?.intent ?? reaction?.intent};
  }
  return {prepare, advance, finish, snapshot, rememberThreat, safeRoute,
    get cautiousOf() { return guard?.id; }, get active() { return Boolean(job); }};
}

export function chasePose(animal, pose, guide) {
  if (guide.phase === 'search') {
    pose.head.yaw += Math.sin(guide.elapsed*5)*0.52;
    pose.earL.pitch -= 0.14;
    pose.earR.pitch -= 0.14;
  } else if (guide.phase === 'watch') {
    pose.head.roll += Math.sin(guide.elapsed*4)*0.18;
  } else if (guide.phase === 'freeze') {
    pose.face.blink = 0;
    pose.face.earFold = 0.76;
  }
  if (guide.cautious) {
    const t = guide.elapsed, alert = guide.alert;
    pose.face.earFold = Math.max(pose.face.earFold, alert*(0.58 + 0.1*Math.sin(t*12)));
    pose.head.y -= 2.2*alert;
    if (guide.face) {
      const turn = wrapAngle(guide.lookYaw - pose.root.yaw);
      pose.head.yaw += alert*(clamp(turn,-0.56,0.56) + 0.1*Math.sin(t*5));
      pose.head.pitch += 0.055*alert*Math.sin(t*9);
    }
  }
  if (guide.shake) {
    pose.head.yaw += 0.35*Math.sin(guide.shake*Math.PI*4)*Math.sin(guide.shake*Math.PI);
  }
  if (guide.phase === 'stalk' || guide.phase === 'ambush') {
    pose.chest.y -= 4;
    pose.head.y -= 6;
    pose.tail.curlSide += 0.24;
  }
  if (guide.roll) {
    const p = rollPose(guide.turns, guide.roll.direction, guide.roll.turns);
    p.root.yaw = guide.yaw;
    return p;
  }
  if (guide.wind != null) {
    const q = guide.wind;
    return animal.pose.lerp(pose, animal.sample('pounce',q*0.47,pose.root.yaw), 1-smoothstep(0.81,1,q));
  }
  if (guide.attack != null) {
    const q = guide.attack;
    const phase = guide.phase === 'pounce' ? 0.47 + q*0.53 : q;
    return animal.pose.lerp(pose,animal.sample(guide.phase,phase,guide.yaw),smoothstep(0,0.14,q));
  }
  return pose;
}

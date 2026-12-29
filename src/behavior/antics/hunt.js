import {smoothstep, wrapAngle} from '../../engine/math.js';
import {aimTongue} from '../../animals/frog/tongue.js';
import {antics} from './journal.js';

const {hypot, sin, PI} = Math;
const distance = (a,b) => hypot(a.x - b.x,a.y - b.y);
const pulse = (t,a,b,c,d) => smoothstep(a,b,t) * (1 - smoothstep(c,d,t));
const contactAt = id => id === 'tailHunt' ? 0.46 : 0.13;
const rolling = p => p.clip === 'roll' || p.clip === 'rollForward' || (p.clip === 'run' && p.speed > 100*p.scale);

function target(peer) {
  if (peer.species === '猫' && Number.isFinite(peer.tip_x) && Number.isFinite(peer.tip_y)) {
    return {x:peer.tip_x, y:peer.tip_y};
  }
  if (peer.species === '仓鼠') return {x:peer.x, y:peer.y - 16*peer.scale};
}

export function tailTip(animal, actor, pose, scale) {
  const tip = animal.solve(pose).tail.at(-1);
  return {tip_x:actor.x + tip.x*scale, tip_y:actor.y + tip.y*scale};
}

// Sample the tip relative to the cat so walking past a still tail is insufficient.
// A failed roll consumes the encounter until the animals actually separate.
export function createHunt(id, journal) {
  const sightings = new Map();
  let job = null;
  function cancel() {
    job?.ticket.cancel();
    job = null;
  }
  function prepare(time, actor, peers, scale, available) {
    for (const [key, seen] of sightings) {
      if (time - seen.last > 2) sightings.delete(key);
      else if (peers.some(p => p.pet_id === key && !p.hidden && !p.airborne && distance(actor,p) <= 185*scale)) {
        // A typing pause or grooming break is still the same encounter.
        seen.last = time;
      }
    }
    if (!available) { cancel(); return false; }
    if (job) {
      const peer = peers.find(p => p.pet_id === job.peer.pet_id && p.species === job.peer.species);
      const point = peer && target(peer);
      if (!point || peer.airborne || peer.hidden || peer.antics_blocked ||
          ['sleep','lieDown','eat','beg','pet'].includes(peer.clip) || distance(peer,actor) > 300*scale) {
        cancel();
        return false;
      }
      job.peer = peer;
      job.point = point;
      job.elapsed = time - job.start;
      return true;
    }
    for (const peer of peers) {
      const point = target(peer);
      if (!point || !peer.pet_id || peer.hidden || peer.airborne || distance(actor,peer) > 185*scale) continue;
      const cat = peer.species === '猫';
      const key = peer.pet_id;
      const offset = {x:point.x - peer.x, y:point.y - peer.y};
      let seen = sightings.get(key);
      if (!seen) {
        seen = {offset, at:time};
        sightings.set(key,seen);
      }
      seen.last = time;
      if (seen.tried || peer.antics_blocked || actor.speed > 22*scale) continue;
      const bearing = Math.atan2(point.x - actor.x,point.y - actor.y);
      const range = distance(point,actor) / scale;
      if (range < 30 || range > (cat ? 96 : 108) || Math.abs(wrapAngle(bearing - actor.yaw)) > (cat ? 1.25 : 0.72)) continue;
      if (cat) {
        if (!peer.available || !['idle','sit'].includes(peer.clip) || peer.speed > 8*peer.scale ||
            distance(peer,point) < 32*peer.scale || distance(peer,actor) < distance(point,actor) + 16*scale) continue;
        if (time - seen.at < 0.12) continue;
        const moved = distance(offset,seen.offset) / peer.scale;
        seen.at = time;
        seen.offset = offset;
        if (moved < 1.2) continue;
      } else if (!rolling(peer)) continue;
      seen.tried = true;
      const kind = cat ? 'tailHunt' : 'rollingHamster';
      const ticket = journal.begin(kind,[{pet_id:id,species:'青蛙'},peer]);
      if (!ticket) continue;
      job = {kind, ticket, peer, point, start:time, elapsed:0};
      return true;
    }
    return false;
  }
  function advance(chosen, actor, scale) {
    if (!job) return null;
    if (!chosen) { cancel(); return null; }
    const {kind, peer, point, elapsed:t} = job;
    const contact = contactAt(kind);
    if (!job.touch && t >= contact) {
      const limit = kind === 'tailHunt' ? 98 : 113;
      if (t > contact + 0.16 || distance(actor,point) > limit*scale ||
          (kind === 'tailHunt' && (!peer.available || !['idle','sit'].includes(peer.clip))) ||
          (kind === 'rollingHamster' && !rolling(peer))) {
        cancel();
        return null;
      }
      job.touch = point;
    }
    if (job.touch && t - contact <= 0.07 && distance(actor,point) <= 112*scale) job.touch = point;
    if (t >= antics[kind].duration) {
      job.ticket.complete();
      job = null;
      return null;
    }
    return {intent:'antic', active:true, id:peer.pet_id, kind, elapsed:t, face:job.touch ?? point};
  }
  function signal() {
    return job?.touch ? {antic_target:job.peer.pet_id, antic_time:job.elapsed - contactAt(job.kind)} : {};
  }
  function apply(pose, actor, scale) {
    if (!job) return;
    const {kind, elapsed:t, touch, point} = job;
    const u = t - contactAt(kind);
    const tip = touch && u > 0.07 ? touch : point;
    const aim = kind === 'tailHunt' ? 1 + 8*scale / Math.max(1,distance(actor,tip)) : 1;
    pose.tongue.extend = pulse(u,-0.12,0,0.07,0.26);
    pose.face.open = 0.75 * pose.tongue.extend;
    aimTongue(pose,actor,{x:actor.x + (tip.x-actor.x)*aim, y:actor.y + (tip.y-actor.y)*aim},scale);
    pose.body.y -= 3 * pulse(u,-0.38,-0.12,0,0.12);
    pose.root.y += 12 * sin(PI * smoothstep(0.11,0.46,u));
    pose.root.pitch -= 0.28 * pulse(u,0.08,0.21,0.26,0.49);
    pose.face.puff += 0.72 * pulse(u,0.17,0.33,0.58,0.91);
    pose.fx.sweat = pulse(u,0.1,0.22,0.46,0.85);
    pose.fx.sweatTime = Math.max(0,u);
  }
  return {prepare, advance, apply, signal, cancel};
}

export function startled(pose, species, id, peers) {
  const cue = peers.find(p => p.species === '青蛙' && p.antic_target === id);
  if (!cue) return;
  const t = cue.antic_time;
  const startle = pulse(t,0,0.1,0.14,0.38);
  const look = pulse(t,0.06,0.23,0.54,0.97);
  if (species === '猫') {
    pose.tail.lift += 0.68 * startle;
    pose.tail.curlSide += 0.74 * startle;
    pose.earL.pitch -= 0.55 * startle;
    pose.earR.pitch -= 0.55 * startle;
    pose.head.yaw += (pose.tail.side < 0 ? -1 : 1) * 0.94 * look;
    pose.head.roll += 0.22 * look;
  } else if (species === '仓鼠') {
    pose.root.y += 7 * startle;
    pose.head.roll -= 0.22 * look;
    pose.fx.sweat = look;
    pose.fx.sweatTime = t;
  }
}

import {comparePeers, peerId} from '../ecology/species.js';
import {clamp} from '../engine/math.js';

export function petClearance(scale, peer) {
  return 48 * (scale + (peer.scale ?? scale));
}

export function petSpacing(actor, slot, peers, scale, dt) {
  let x = 0, y = 0;
  const moving = (actor.speed ?? 0) > 5 * scale;
  for (const peer of peers) {
    if (peer.airborne || peer.hidden) continue;
    const dx = actor.x - peer.x, dy = actor.y - peer.y;
    const distance = Math.hypot(dx, dy);
    const gap = petClearance(scale, peer) - distance;
    if (gap <= 0) continue;
    const step = Math.min(240 * scale, gap * 8.5) * dt;
    if (distance <= 0.01) {
      x += step * (slot < peer.slot ? -1 : 1);
      continue;
    }
    const nx = dx / distance, ny = dy / distance;
    x += step * nx;
    y += step * ny;
    // Right-hand tangential yield slip so two pets meeting head-on slide past instead of deadlocking.
    if (moving || peer.moving) {
      const slip = step * (moving && !peer.moving ? 0.55 : 0.35);
      x += -ny * slip;
      y += nx * slip;
    }
  }
  return {x, y};
}

// Steer around a peer blocking the forward path toward `target` so pets yield cleanly instead of colliding.
export function steerAroundPeers(actor, slot, target, peers, scale, bounds) {
  if (!target || !peers?.length) return target;
  const tdx = target.x - actor.x, tdy = target.y - actor.y;
  const targetDist = Math.hypot(tdx, tdy);
  if (targetDist < 12 * scale) return target;
  const dirX = tdx / targetDist, dirY = tdy / targetDist;
  // Right-hand perpendicular to travel direction (consistent right-side passing when two pets meet head-on).
  const rightX = -dirY, rightY = dirX;
  let blocker = null, bestAlong = Infinity;
  for (const peer of peers) {
    if (peer.airborne || peer.hidden) continue;
    const clearance = petClearance(scale, peer);
    const pdx = peer.x - actor.x, pdy = peer.y - actor.y;
    const along = pdx * dirX + pdy * dirY;
    if (along <= -10 * scale || along >= Math.min(targetDist, clearance * 1.65)) continue;
    const lateral = pdx * rightX + pdy * rightY;
    if (Math.abs(lateral) >= clearance * 0.92) continue;
    if (along < bestAlong) {
      bestAlong = along;
      blocker = {peer, clearance, along, lateral};
    }
  }
  if (!blocker) return target;
  // If peer is clearly off-center, steer toward the wider open side; if nearly head-on, yield to the right.
  const deadCenter = Math.abs(blocker.lateral) < 18 * scale;
  const side = deadCenter ? 1 : (blocker.lateral > 0 ? -1 : 1);
  const detourForward = Math.max(24 * scale, Math.min(targetDist, blocker.along + blocker.clearance * 0.55));
  const detourLateral = blocker.clearance * 1.15 * side;
  const nextX = actor.x + dirX * detourForward + rightX * detourLateral;
  const nextY = actor.y + dirY * detourForward + rightY * detourLateral;
  return bounds ? bounds(nextX, nextY) : {x: nextX, y: nextY};
}

export function socialCuriosity(personality, petId, animalId) {
  if (Number.isFinite(personality.curiosity)) return clamp(personality.curiosity);
  let character = 0;
  for (const c of `${petId}/${animalId}`) character = (character * 31 + c.charCodeAt(0)) >>> 0;
  return clamp(0.48 * personality.playful + 0.27 * (1 - personality.lazy) +
    0.12 * personality.talkative + 0.18 * ((character % 101) / 100), 0, 1);
}

const greetingRange = (scale, peer) => petClearance(scale, peer) + 32 * scale;
const peerDistance = (actor, peer) => Math.hypot(actor.x - peer.x, actor.y - peer.y);

// Preview, execution and the arena must rank the same eligible peer.
export function socialCandidate(actor, peers, {scale, curiosity, preferCat, met}) {
  let candidate = null, preferred = false, nearest = Infinity;
  for (const peer of peers) {
    const cat = Boolean(preferCat) && peer.species === '猫';
    if (peer.hidden || !peer.available || peer.airborne || (!peer.moving && !cat) || met?.has(peerId(peer))) continue;
    const distance = Math.hypot(actor.x - peer.x, actor.y - peer.y);
    if (distance > (250 + 270 * curiosity + (cat ? 135 : 0)) * scale ||
        distance <= greetingRange(scale, peer)) continue;
    if (!candidate || cat && !preferred || cat === preferred &&
        (distance < nearest || distance === nearest && comparePeers(peer, candidate) < 0)) {
      candidate = peer;
      nearest = distance;
      preferred = cat;
    }
  }
  return {candidate, preferred};
}

function encounterCandidate(slot, actor, peers, scale, met) {
  let candidate = null;
  let nearest = Infinity;
  for (const peer of peers) {
    // Give an unplanned encounter a single initiator, even with delayed peer snapshots.
    if (!peer.available || peer.hidden || peer.airborne || peer.slot == null ||
        (!peer.moving && (actor.speed ?? 0) <= 10 * scale) ||
        !(slot < peer.slot) || peer.approaching === slot || peer.greeting_to != null ||
        met.has(peerId(peer))) continue;
    const distance = peerDistance(actor, peer);
    if (distance <= greetingRange(scale, peer) && (distance < nearest ||
        distance === nearest && comparePeers(peer, candidate) < 0)) {
      candidate = peer;
      nearest = distance;
    }
  }
  return candidate;
}

function pendingInvitation(slot, actor, peers, scale, answered, replyId) {
  return peers.find(peer => peer.greeting_to === slot && !peer.hidden && !peer.airborne &&
    (replyId === peerId(peer) || !answered.has(peerId(peer))) &&
    peerDistance(actor, peer) <= petClearance(scale, peer) + 70 * scale);
}

export function createPetSocial(slot, random = Math.random) {
  let approach;
  let reply;
  let greetingTo = null;
  let facingSlot;
  let hold = 0;
  let nextAttempt = 2 + (typeof slot === 'number' ? slot : slot.charCodeAt(0) % 6) * 0.6;
  let time = 0;
  const answered = new Set();
  const met = new Set();

  function advance(dt, actor, peers, {available, interrupt, ready, scale, curiosity, interest = 0.5,
    preferCat = false, encounterPeers = peers}) {
    time += dt;
    const distance = peer => peerDistance(actor, peer);
    for (const id of answered) {
      if (!encounterPeers.some(peer => peerId(peer) === id && peer.greeting_to === slot)) answered.delete(id);
    }
    for (const id of met) {
      if (!encounterPeers.some(peer => peerId(peer) === id &&
          distance(peer) <= greetingRange(scale, peer) + 24 * scale)) met.delete(id);
    }
    // An already approaching peer gets the first move when the pair comes into range.
    for (const peer of encounterPeers) {
      if ((peer.greeting_to === slot ||
          (peer.approaching === slot && (approach?.slot !== peer.slot || peer.slot < slot))) &&
          distance(peer) <= greetingRange(scale, peer)) met.add(peerId(peer));
    }
    if (hold > 0) {
      hold -= dt;
      if (!interrupt && hold > 0) {
        const face = encounterPeers.find(peer => peer.slot === facingSlot && Number.isFinite(distance(peer)));
        return {active:true, greetingTo, face};
      }
      hold = 0;
      greetingTo = null;
      return {finished: true};
    }
    if (!available) {
      approach = reply = null;
      return {};
    }

    const invitation = pendingInvitation(slot, actor, encounterPeers, scale, answered, reply?.id);
    if (invitation && reply?.id !== peerId(invitation)) {
      const id = peerId(invitation);
      approach = null;
      answered.add(id);
      if (random() >= clamp(interest)) {
        reply = null;
        return {};
      }
      reply = {id, time: time + 0.75};
    }
    if (reply && invitation) {
      if (!ready || time < reply.time) return {active: true, face: invitation};
      reply = null;
      facingSlot = invitation.slot;
      hold = 1.45;
      nextAttempt = time + 7;
      return {active: true, face: invitation, greet: true};
    }
    reply = null;

    if (!approach) {
      const peer = encounterCandidate(slot, actor, encounterPeers, scale, met);
      if (peer) approach = {slot:peer.slot, id:peerId(peer), until:time + 7};
    }
    if (!approach && time >= nextAttempt) {
      nextAttempt = time + 1.3 + (1 - curiosity) * 3;
      const {candidate: peer, preferred} = socialCandidate(actor, peers, {scale, curiosity, preferCat, met});
      if (peer && random() < (preferred ? Math.max(0.72, curiosity) : curiosity)) {
        approach = {slot: peer.slot, id:peerId(peer), until: time + 7};
      }
    }
    if (!approach) return {};
    const peer = encounterPeers.find(other => other.slot === approach.slot && peerId(other) === approach.id);
    if (!peer?.available || peer.hidden || peer.airborne || approach.until < time ||
        (peer.approaching === slot && peer.slot < slot)) {
      approach = null;
      nextAttempt = time + 3;
      return {};
    }

    const range = distance(peer);
    const reach = petClearance(scale, peer) + 22 * scale;
    if (range <= greetingRange(scale, peer)) {
      if (!approach.accepted) {
        const id = peerId(peer);
        const firstMeeting = !met.has(id);
        met.add(id);
        if (!firstMeeting || random() >= 0.4 + 0.6 * clamp(curiosity)) {
          approach = null;
          nextAttempt = time + 3;
          return {};
        }
        approach.accepted = true;
      }
      if (!ready) return {active: true, face: peer, approaching: peer.slot};
      approach = null;
      facingSlot = peer.slot;
      greetingTo = peer.slot;
      hold = 2.65;
      nextAttempt = time + 9;
      return {active: true, face: peer, greet: true, greetingTo};
    }
    const step = Math.min(range - reach, 95 * scale) / range;
    return {active: true, approaching: peer.slot,
      target: {x: actor.x + (peer.x - actor.x) * step, y: actor.y + (peer.y - actor.y) * step}};
  }

  function peek(actor, peers, {scale, curiosity, preferCat = false, encounterPeers = peers}) {
    const invited = Boolean(pendingInvitation(slot, actor, encounterPeers, scale, answered, reply?.id));
    const meeting = Boolean(hold > 0 || approach?.accepted || encounterCandidate(slot, actor, encounterPeers, scale, met));
    const active = hold > 0 || Boolean(reply && invited) ||
      Boolean(approach && encounterPeers.some(other => other.slot === approach.slot && peerId(other) === approach.id && other.available && !other.airborne));
    const {candidate, preferred} = socialCandidate(actor, peers, {scale, curiosity, preferCat, met});
    return {active, invited, meeting, candidate:Boolean(candidate), preferred};
  }

  return {advance, peek, get holding() { return hold > 0; }};
}

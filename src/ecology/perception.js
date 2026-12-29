import {comparePeers, instincts, peerId} from './species.js';

// Never expose a hidden animal's live coordinates, even to the social controller.
export function perceive(actor, peers, {id, species, scale, relationships}) {
  const result = [];
  const sight = instincts[species]?.sight ?? 330;
  for (const peer of peers) {
    if (peer.hidden || peer.airborne || peerId(peer) === id) continue;
    const dx = peer.x - actor.x, dy = peer.y - actor.y;
    const range = Math.hypot(dx, dy);
    const distance = range / scale;
    if (!Number.isFinite(distance) || distance > sight) continue;
    const front = (dx * Math.sin(actor.yaw) + dy * Math.cos(actor.yaw)) / (range || 1);
    // Allow close peripheral detection, but no long-range tracking through the back.
    if (front < -0.42 && distance > 145) continue;
    const speed = (peer.speed ?? (peer.moving ? 55 * scale : 0)) / scale;
    const heading = peer.yaw ?? 0;
    const approach = -(dx * Math.sin(heading) + dy * Math.cos(heading)) / (range || 1);
    const target = peerId(peer);
    result.push({peer, id:target, distance, speed, closing:approach * speed,
      miss:Math.abs(dx * Math.cos(heading) - dy * Math.sin(heading)) / scale,
      relationship:relationships.read(target)});
  }
  return result.sort((a, b) => a.distance - b.distance || comparePeers(a.peer, b.peer));
}

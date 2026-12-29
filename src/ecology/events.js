import {peerId, comparePeers} from './species.js';

// Only original calls open a short reply window. An answer never becomes a new call.
export function createCallListener(id) {
  let source, pending, quietUntil = 0;
  return function listen(time, actor, peers, scale, enabled) {
    const nearby = peers.filter(p => p.species === '青蛙' &&
      Math.hypot(actor.x - p.x, actor.y - p.y) < 410 * scale);
    const calling = nearby.filter(p => p.vocal).sort(comparePeers)[0];
    if (!enabled) {
      source = pending = null;
      return;
    }
    if (calling) {
      pending = null;
      if (time >= quietUntil) {
        const angle = Math.atan2(calling.x - actor.x, calling.y - actor.y);
        source = {id:peerId(calling), direction:Math.round(angle * 4 / Math.PI) * Math.PI / 4};
      }
      return;
    }
    if (source) {
      if (!nearby.some(p => p.available && peerId(p) !== source.id && peerId(p) < id)) {
        pending = {...source, start:time + 0.28, end:time + 0.85};
      }
      source = null;
      quietUntil = time + 30;
    }
    if (pending && time > pending.end) pending = null;
    if (pending && time >= pending.start) return pending;
  };
}

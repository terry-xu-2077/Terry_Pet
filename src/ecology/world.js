import {peerId} from './species.js';
import {createCallListener} from './events.js';
import {perceive} from './perception.js';
import {createRelationships} from './relationships.js';

// One observer per pet. Input snapshots and the scene clock are shared, memories are private.
export function createObserver(id, storage = null) {
  const relationships = createRelationships(id, storage);
  let lastSeen = null;
  const listen = createCallListener(id);
  let protectedUntil;
  let lastResult = null;
  function sample(time, actor, peers, species, scale, available) {
    protectedUntil ??= time + relationships.remaining();
    const call = species === '青蛙' && listen(time, actor, peers, scale, available);
    const visible = perceive(actor, peers, {id, species, scale, relationships});
    if (lastSeen && time - lastSeen.time > 0.8) lastSeen = null;
    const hunter = available && peers.find(p => p.pursuing === id && !p.hidden && !p.airborne);
    return {time, id, species, scale, visible, call, lastSeen, pursuer:hunter ? peerId(hunter) : null, protected:time < protectedUntil};
  }
  function remember(time, subject) {
    const {x, y, species} = subject.peer;
    lastSeen = {id:subject.id, species, x, y, time};
  }
  function finish(time, target, result, reason) {
    if (result === 'fled') protectedUntil = time + 20;
    if (result) relationships.record(target, result);
    lastResult = {time, target, result, reason, relationship:relationships.read(target)};
    lastSeen = null;
  }
  return {sample, remember, finish, get lastResult() { return lastResult; }};
}

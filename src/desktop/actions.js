import {createIdleDraw,idleTiming} from '../behavior/sequences.js';
import {behaviorGraph} from '../behavior/graph.js';
export {desktopActionSequences} from '../behavior/sequences.js';

const LOOP_REPETITIONS = {sleep: 2, flap: 3, march: 2};

export function createDesktopActions(random = Math.random, graph = behaviorGraph, gate = graph.createGate(random)) {
  let time = 0;
  let species;
  let lottery;
  let sequence = [];
  let clip = null;
  let remaining = 0;
  const timing=graph.idleDraw??idleTiming;
  let cooldown = timing.initial;

  function reset() {
    sequence = [];
    clip = null;
    remaining = 0;
    cooldown = timing.repeat;
  }

  function react(animal, action) {
    sequence = [];
    clip = action;
    remaining = animal.clips[action].duration;
    return action;
  }

  function advance(dt, animal, canStart, parameters = () => ({species})) {
    time += dt;
    if (animal.species !== species) {
      species = animal.species;
      lottery = createIdleDraw(species,graph,random);
      reset();
      cooldown = timing.initial;
    }
    if (clip) {
      remaining -= dt;
      if (remaining > 0) return null;
      if (!sequence.length) {
        reset();
        return 'follow';
      }
    } else {
      if (!canStart) return null;
      let values, selected;
      if (lottery.timed.length) {
        values = parameters();
        selected = lottery.timed.find(([clip]) => gate.test('clip_'+clip,values,values.time ?? time,{draw:'clip_'+clip}));
      }
      if (!selected) {
        cooldown -= dt;
        if (cooldown > 0) return null;
        values ??= parameters();
        selected = lottery.draw(gate,values,values.time ?? time);
      }
      if (!selected) { cooldown = timing.repeat; return null; }
      sequence = [...selected];
    }
    clip = sequence.shift();
    remaining = animal.clips[clip].duration * (LOOP_REPETITIONS[clip] ?? 1);
    return clip;
  }

  function inspect() {
    if (lottery) return {...lottery.inspect(),playing:clip!==null,wait:Math.max(0,cooldown)};
  }
  return {advance, react, reset, inspect, get playing() { return clip !== null; }};
}

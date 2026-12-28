export const desktopActionSequences = {
  猫: [
    ['loading'], ['wash'], ['knead'], ['lieDown', 'sleep', 'wake'], ['stretch']
  ],
  青蛙: [['tilt'], ['croak'], ['jump'], ['roll'], ['sit'], ['sleep']],
  仓鼠: [['nibble', 'stuff'], ['wash'], ['squeak'], ['sit', 'nibble'], ['sleep']],
  鸭: [
    ['flap'], ['march'], ['dance'], ['wag'], ['sit'], ['sleep']
  ]
};

const LOOP_REPETITIONS = {sleep: 2, flap: 3, march: 2};

export function createDesktopActions(random = Math.random) {
  let species;
  let deck = [];
  let sequence = [];
  let clip = null;
  let remaining = 0;
  let cooldown = 8;

  function reset() {
    sequence = [];
    clip = null;
    remaining = 0;
    cooldown = 5;
  }

  function react(animal, action) {
    sequence = [];
    clip = action;
    remaining = animal.clips[action].duration;
    return action;
  }

  function advance(dt, animal, canStart) {
    if (animal.species !== species) {
      species = animal.species;
      deck = [];
      reset();
      cooldown = 8;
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
      cooldown -= dt;
      if (cooldown > 0) return null;
      if (!deck.length) {
        deck = [...desktopActionSequences[species]];
        for (let i = deck.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [deck[i], deck[j]] = [deck[j], deck[i]];
        }
      }
      sequence = [...deck.pop()];
    }
    clip = sequence.shift();
    remaining = animal.clips[clip].duration * (LOOP_REPETITIONS[clip] ?? 1);
    return clip;
  }

  return {advance, react, reset, get playing() { return clip !== null; }};
}

import savedFits from './saved-fits.json' with {type: 'json'};
import legacyFits from './legacy-fits.json' with {type: 'json'};

const dinoCollarFit = {y: 0.6, pitch: 9, z: 0.8, scale: 1.16};

const dinoFits = {
  'head:cowboyHat': {y: 5, pitch: -7, z: -6},
  'head:topHat': {z: -4, y: 4.2, pitch: -7},
  'head:straw': {z: -4, y: 3.2, scale: 1.06, yaw: -7, roll: -10, x: -2.6},
  'head:cap': {scale: 1.2, z: -2.8, pitch: -12, y: -3},
  'head:headphones': {y: 4.4, z: -5.6, scale: 1.04},
  'head:crown': {pitch: 11, z: -10.4, y: 2.8},
  'head:parting': {pitch: -1, z: -12.8, y: -1.2, scale: 1.04},
  'head:greenBud': {y: 5, z: -6.8},
  'head:egg': {z: -2.8, y: 0.6},
  'head:chef': {z: -5, pitch: -9, scale: 1.1},
  'head:party': {pitch: 5, y: 4.2},
  'head:beret': {y: 2, roll: 7},
  'head:horns': {z: -8.2, pitch: -10, y: -3},
  'head:antenna': {z: -4.8},
  'head:propeller': {z: -3.6, y: 3},
  'neck:bow': dinoCollarFit,
  'neck:bell': dinoCollarFit,
  'neck:clover': dinoCollarFit,
  'neck:tie': dinoCollarFit,
  'neck:fish': dinoCollarFit,
  'neck:medal': dinoCollarFit,
  'neck:scarf': dinoCollarFit,
  'neck:jersey': {y: 6.6},
  'neck:carrot': dinoCollarFit,
  'face:glasses': {pitch: -17, z: 6, y: 2},
  'face:sunglasses': {z: 3.6, pitch: -11, y: -0.8},
  'face:patch': {pitch: -16, y: -2.4},
  'face:blush': {y: 3.6, z: 6},
  'face:moustache': {z: 2.4, y: 10.4},
  'face:visor': {y: 6, pitch: -8}
};

export function presetFit(petId, key) {
  const base = petId === 'dino' ? dinoFits[key] : undefined;
  const saved = savedFits[petId]?.[key];
  return saved ? {...base, ...saved} : base;
}

// Snapshot of the fits authored before the accessory pivots moved.
export function legacyPresetFit(petId, key) {
  const base = petId === 'dino' ? dinoFits[key] : undefined;
  const saved = legacyFits[petId]?.[key];
  return saved ? {...base, ...saved} : base;
}

export function updateSavedFits(fits) {
  Object.assign(savedFits, fits);
}

// Preset behavioral traits per cat breed (drives idle autonomy and hidden ball-interest threshold).
// - talkative: tendency to meow during idle
// - playful:   tendency to initiate autonomous ball play & pounces
// - lazy:      tendency to stretch, sit earlier and nap sooner
// - ballDrive: initial/target interest in the tennis ball
// - ballDecay: rate at which ball interest drains while playing
// - ballThreshold: hidden boredom threshold below which the cat stops playing and returns to idle
// - clingy: 0-1 stickiness; scales mouse interest time and toy chase/pounce/flight eagerness
// - idleMin/idleMax: seconds between autonomous idle actions
export const personalities = {
  siamese: {
    label: '粘人话痨',
    clingy: 0.92,
    talkative: 0.90, playful: 0.66, lazy: 0.36, rollChance: 0.04,
    ballDrive: 0.68, ballDecay: 0.085, ballThreshold: 0.25,
    idleMin: 3.2, idleMax: 6.4
  },
  british: {
    label: '佛系稳重',
    clingy: 0.25,
    talkative: 0.24, playful: 0.28, lazy: 0.86, rollChance: 0.02,
    ballDrive: 0.36, ballDecay: 0.16, ballThreshold: 0.36,
    idleMin: 6.0, idleMax: 10.5
  },
  silver: {
    label: '活力运动',
    clingy: 0.42,
    talkative: 0.44, playful: 0.88, lazy: 0.28, rollChance: 0.05,
    ballDrive: 0.90, ballDecay: 0.055, ballThreshold: 0.20,
    idleMin: 3.0, idleMax: 5.8
  },
  ragdoll: {
    label: '温柔粘人',
    clingy: 0.88,
    talkative: 0.56, playful: 0.40, lazy: 0.72, rollChance: 0.03,
    ballDrive: 0.44, ballDecay: 0.135, ballThreshold: 0.33,
    idleMin: 5.0, idleMax: 8.8
  },
  ginger: {
    label: '慵懒干饭',
    clingy: 0.55,
    talkative: 0.52, playful: 0.44, lazy: 0.82, rollChance: 0.05,
    ballDrive: 0.48, ballDecay: 0.14, ballThreshold: 0.34,
    idleMin: 5.2, idleMax: 9.0
  },
  tuxedo: {
    label: '神经质戏精',
    clingy: 0.7,
    talkative: 0.82, playful: 0.95, lazy: 0.22, rollChance: 0.16,
    ballDrive: 0.92, ballDecay: 0.06, ballThreshold: 0.18,
    idleMin: 2.4, idleMax: 5.0
  },
  golden: {
    label: '甜美温和',
    clingy: 0.78,
    talkative: 0.60, playful: 0.58, lazy: 0.52, rollChance: 0.04,
    ballDrive: 0.58, ballDecay: 0.10, ballThreshold: 0.28,
    idleMin: 4.2, idleMax: 7.6
  },
  lihua: {
    label: '敏锐猎手',
    clingy: 0.2,
    talkative: 0.26, playful: 0.92, lazy: 0.24, rollChance: 0.03,
    ballDrive: 0.95, ballDecay: 0.048, ballThreshold: 0.16,
    idleMin: 2.8, idleMax: 5.6
  },
  whiteCat: {
    label: '优雅好奇',
    clingy: 0.68,
    talkative: 0.58, playful: 0.64, lazy: 0.48, rollChance: 0.06,
    ballDrive: 0.66, ballDecay: 0.095, ballThreshold: 0.26,
    idleMin: 3.8, idleMax: 7.2
  }
};


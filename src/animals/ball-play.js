// A rolling toy stands in for moving prey only where chasing it fits the pet.
const ballPlayers=new Set(['猫','犬','青蛙','小恐龙']);

export const playsBall=species=>ballPlayers.has(species);

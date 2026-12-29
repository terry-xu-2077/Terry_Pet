// World traits use intrinsic body size, never the user's display zoom.
export const instincts = {
  猫: {size:1, sight:540, hunting:0.9, vigilance:0.25, flock:0.15},
  鸭: {size:0.68, sight:570, hunting:0, vigilance:0.42, flock:0.9},
  青蛙: {size:0.26, sight:360, hunting:0, vigilance:0.76, flock:0},
  仓鼠: {size:0.21, sight:330, hunting:0, vigilance:0.91, flock:0}
};

export const peerId = peer => String(peer.pet_id ?? peer.slot);
export function comparePeers(a, b) {
  const x = peerId(a), y = peerId(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

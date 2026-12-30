// World traits use intrinsic body size, never the user's display zoom.
export const instincts = {
  螃蟹:{size:0.32,sight:390,hunting:0,vigilance:0.48,flock:0.32},
  蜗牛:{size:0.14,sight:220,hunting:0,vigilance:0.8,flock:0.1},
  蜜蜂:{size:0.11,sight:600,hunting:0,vigilance:0.5,flock:0.92},
  乌龟:{size:0.44,sight:360,hunting:0,vigilance:0.57,flock:0.24},
  守宫:{size:0.25,sight:415,hunting:0,vigilance:0.65,flock:0.12},
  浣熊:{size:0.57,sight:700,hunting:0.32,vigilance:0.45,flock:0.39},
  变色龙:{size:0.34,sight:620,hunting:0,vigilance:0.62,flock:0.08},
  小鸡: {size:0.3, sight:420, hunting:0, vigilance:0.58, flock:0.85},
  犬: {size:1.05, sight:590, hunting:0, vigilance:0.22, flock:0.78},
  小恐龙: {size:1, sight:510, hunting:0, vigilance:0.18, flock:0.32},
  玉米蛇: {size:0.38, sight:410, hunting:0, vigilance:0.52, flock:0},
  小羊: {size:0.62, sight:480, hunting:0, vigilance:0.49, flock:0.82},
  兔子: {size:0.39, sight:520, hunting:0, vigilance:0.68, flock:0.42},
  玄凤鹦鹉: {size:0.32, sight:560, hunting:0, vigilance:0.5, flock:0.65},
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

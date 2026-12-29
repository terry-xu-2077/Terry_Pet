// Multipliers affect optional activity only. User input, feeding and escape keep their priorities.
export function activityRate(species, hour, raining = false) {
  const night = hour >= 21 || hour < 6;
  const twilight = hour >= 5 && hour < 8 || hour >= 17 && hour < 20;
  if (species === '仓鼠') return night ? 1.24 : 0.91;
  if (species === '青蛙') return (raining ? 1.16 : 1) * (night ? 1.1 : 0.97);
  if (species === '鸭') return night ? 0.78 : 1.04;
  return twilight ? 1.18 : 0.96;
}

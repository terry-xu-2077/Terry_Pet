// Hand-authored pet archetypes. Only visible personality traits participate.
const keys = ['talkative', 'playful', 'lazy', 'ballDrive', 'curiosity', 'clingy', 'shyness'];
const templates = {
  INTJ: ['独立策士', 3, 4, 5, 9, 9, 3, 4],
  INTP: ['好奇学者', 3, 6, 8, 5, 10, 3, 5],
  ENTJ: ['行动队长', 8, 6, 2, 10, 6, 3, 2],
  ENTP: ['点子大王', 9, 9, 3, 5, 10, 3, 2],
  INFJ: ['安静守护', 3, 3, 6, 6, 8, 9, 6],
  INFP: ['午睡诗人', 3, 5, 9, 3, 8, 8, 8],
  ENFJ: ['贴心伙伴', 9, 5, 3, 5, 8, 10, 3],
  ENFP: ['热情探险', 8, 9, 3, 3, 9, 8, 3],
  ISTJ: ['专注巡逻', 2, 3, 6, 10, 4, 5, 4],
  ISFJ: ['暖心陪伴', 3, 3, 6, 4, 4, 10, 7],
  ESTJ: ['认真领队', 9, 5, 4, 9, 3, 6, 2],
  ESFJ: ['爱聊跟班', 10, 6, 5, 4, 3, 10, 4],
  ISTP: ['独行猎手', 2, 8, 5, 9, 6, 2, 2],
  ISFP: ['悠闲漫步', 2, 7, 9, 4, 5, 7, 6],
  ESTP: ['追球健将', 7, 10, 2, 9, 5, 3, 1],
  ESFP: ['开心玩伴', 9, 10, 4, 5, 4, 8, 3]
};

// For a shared budget, reserve the pet's ability points first. Adjust the
// smallest deviations one point at a time, staying within the slider limits.
export function personalityPresets(fields, budget) {
  const active = keys.filter(key => fields.includes(key));
  return Object.entries(templates).map(([type, [name, ...values]]) => {
    const base = Object.fromEntries(active.map(key => [key, values[keys.indexOf(key)]]));
    const points = {...base};
    if (budget != null) {
      let delta = Math.round(budget) - active.reduce((sum, key) => sum + points[key], 0);
      const step = Math.sign(delta);
      while (delta) {
        let best, cost = Infinity;
        for (const key of active) {
          const next = points[key] + step;
          if (next < 1 || next > 10) continue;
          const change = step * (points[key] - base[key]);
          if (change < cost) { best = key; cost = change; }
        }
        if (!best) break;
        points[best] += step;
        delta -= step;
      }
    }
    return {type, name, points};
  });
}

export function closestPreset(presets, points) {
  let match, distance = Infinity;
  for (const preset of presets) {
    let score = 0;
    for (const key in preset.points) score += (points[key] - preset.points[key]) ** 2;
    if (score < distance) { match = preset; distance = score; }
  }
  return {match, exact:distance < 1e-9};
}

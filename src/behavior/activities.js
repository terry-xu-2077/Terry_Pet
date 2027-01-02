import {clamp} from '../engine/math.js';

// Score non-ball everyday intents: rest/wake, companion social interaction, exploration, and begging when hungry.
// Returns 0 for ineligible intents so memory preferences can only bias eligible actions.
export function scoreActivities(scores, {actor, traits = {}, rest, social, explore, care = null}, begLimit = 0.36) {
  const lazy = traits.lazy ?? 0.5;
  const curiosity = traits.curiosity ?? 0.5;
  const talkative = traits.talkative ?? 0.5;
  const shy = traits.shyness ?? 0.35;
  const fatigue = clamp(actor?.runFatigue ?? 0);
  const careFatigue = care && Number.isFinite(care.energy) ? clamp(1 - care.energy) : 0;
  const tiredness = Math.max(fatigue, careFatigue > 0.55 ? (careFatigue - 0.35) : 0);
  const hunger = care && Number.isFinite(care.hunger) ? clamp(care.hunger) : 1;
  const affinity = care && Number.isFinite(care.affinity) ? clamp(care.affinity) : 0;

  if (!rest || rest.wake) {
    scores.rest = 0;
  } else if (rest.active) {
    scores.rest = 0.85;
  } else if (rest.enter) {
    scores.rest = 0.82;
  } else if (rest.canRest) {
    const drowsy = clamp(rest.drowsy ?? 0);
    const tired = Boolean(actor?.runTired) || careFatigue >= 0.78;
    const raw = (tired ? 0.34 : 0.12) + 0.24 * tiredness +
      0.18 * lazy * Math.max(tiredness, drowsy) + 0.22 * drowsy;
    scores.rest = tired || tiredness > 0.2 || drowsy > 0 ? clamp(raw) : 0;
  } else {
    scores.rest = 0;
  }

  if (!social?.available) {
    scores.social = 0;
  } else if (social.invited) {
    scores.social = clamp(0.52 + 0.16 * talkative + 0.12 * curiosity - 0.12 * shy, 0.58, 1);
  } else if (social.meeting) {
    scores.social = 0.58;
  } else if (social.active) {
    scores.social = clamp(0.44 + 0.16 * curiosity + 0.10 * talkative - 0.08 * shy);
  } else if (social.candidate) {
    const raw = 0.18 + 0.24 * curiosity + 0.12 * talkative +
      (social.preferred ? 0.14 : 0) - 0.16 * shy - 0.10 * tiredness;
    scores.social = raw > 0.05 ? clamp(raw) : 0;
  } else {
    scores.social = 0;
  }

  if (!explore?.available || (!explore.active && !explore.ready)) {
    scores.explore = 0;
  } else {
    const interest = clamp(explore.interest ?? 0.5);
    const hungerPenalty = hunger < 0.25 ? 0.08 : 0;
    const raw = 0.16 + 0.26 * curiosity + 0.12 * interest -
      0.16 * lazy - 0.18 * tiredness - hungerPenalty + (explore.active ? 0.08 : 0);
    scores.explore = raw > 0.05 ? clamp(raw) : 0;
  }

  if (care?.canBeg && hunger <= begLimit) {
    scores.beg = clamp((1 - hunger / (begLimit + 0.02)) * (0.46 + 0.16 * talkative + 0.14 * affinity));
  } else {
    scores.beg = 0;
  }
}

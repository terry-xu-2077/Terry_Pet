// Clinginess (0-1): explicit personality.clingy, otherwise derived from talkative + lazy.
export const clinginess = p => Math.min(1, Math.max(0, p?.clingy ?? 0.6 * (p?.talkative ?? 0.5) + 0.4 * (p?.lazy ?? 0.5)));

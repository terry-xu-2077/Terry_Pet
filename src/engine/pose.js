import { clamp, smoothstep, wrapAngle } from './math.js';

// Pose channels contain numeric fields. Interpolate wrapped angles via the shortest arc.
export function createPose(rest, angles = [], delayedGroup = null) {
  const wrapped = new Set(angles);
  const Pose = {
    rest() { return Pose.clone(rest); },
    clone(p) {
      const out = {};
      for (const k in p) {
        const group = p[k], copy = {};
        for (const f in group) copy[f] = Array.isArray(group[f]) ? group[f].slice() : group[f];
        out[k] = copy;
      }
      return out;
    },
    merge(dst, src) {
      if (!src) return dst;
      for (const k in src) if (dst[k]) Object.assign(dst[k], src[k]);
      return dst;
    },
    make(spec) { return Pose.merge(Pose.rest(), spec); },
    over(base, spec) { return Pose.merge(Pose.clone(base), spec); },
    difference(base, pose) {
      const delta = {};
      for (const group in base) {
        for (const field in base[group]) {
          const from = base[group][field], to = pose[group]?.[field];
          if (from === to) continue;
          const value = Array.isArray(from) ? from.map((item, i) => (to?.[i] ?? 0) - item) :
            wrapped.has(group + '.' + field) ? wrapAngle((to ?? 0) - from) : (to ?? 0) - from;
          if (Array.isArray(value) ? value.some(item => item !== 0) : value !== 0) {
            (delta[group] ??= {})[field] = value;
          }
        }
      }
      return delta;
    },
    offset(base, delta) {
      const out = Pose.clone(base);
      for (const group in delta) {
        for (const field in delta[group]) {
          const value = delta[group][field];
          const from = base[group]?.[field];
          out[group][field] = Array.isArray(value) ? value.map((v, i) => (from?.[i] ?? 0) + v) : (from ?? 0) + value;
        }
      }
      return out;
    },
    lerp(a, b, t, delayedT = t) {
      const out = {};
      for (const k in a) {
        const kt = k === delayedGroup ? delayedT : t;
        out[k] = {};
        for (const f in a[k]) {
          const va = a[k][f], vb = b[k][f];
          if (Array.isArray(va)) {
            out[k][f] = va.map((value, i) => value + ((vb?.[i] ?? 0) - value) * kt);
          } else {
            out[k][f] = wrapped.has(k + '.' + f) ? va + wrapAngle(vb - va) * kt : va + (vb - va) * kt;
          }
        }
      }
      return out;
    }
  };
  return Pose;
}

export function buildSeq(keys, lagMap = {}) {
  const n = keys.length;
  const times = keys.map(k => k[0]);
  if (n < 2 || times.some((t, i) => !Number.isFinite(t) || (i > 0 && t <= times[i - 1]))) {
    throw Error('Keyframe times must be strictly increasing');
  }
  const groups = Object.keys(keys[0][1]);
  const tracks = {};

  for (const g of groups) {
    tracks[g] = {};
    for (const f in keys[0][1][g]) {
      const vals = keys.map(k => k[1][g]?.[f]);
      if (vals.some(v => !Number.isFinite(v))) throw Error('Invalid keyframe channel: ' + g + '.' + f);
      const slopes = [];
      const mi = new Array(n).fill(0);
      const mo = new Array(n).fill(0);
      for (let i = 0; i < n - 1; i++) slopes.push((vals[i + 1] - vals[i]) / (times[i + 1] - times[i]));
      for (let i = 1; i < n - 1; i++) {
        if (keys[i][2] === 'hit') {
          mi[i] = 2 * slopes[i - 1];
          mo[i] = 0;
          continue;
        }
        if (slopes[i - 1] * slopes[i] > 0) {
          const h0 = times[i] - times[i - 1], h1 = times[i + 1] - times[i];
          const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
          mi[i] = mo[i] = (w1 + w2) / (w1 / slopes[i - 1] + w2 / slopes[i]);
        }
      }
      tracks[g][f] = {v: vals, mi, mo};
    }
  }

  function sample(tr, t) {
    let i = 0;
    while (i < n - 2 && t >= times[i + 1]) i++;
    const h = times[i + 1] - times[i];
    const u = clamp((t - times[i]) / h);
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * tr.v[i]
         + (u3 - 2 * u2 + u) * h * tr.mo[i]
         + (3 * u2 - 2 * u3) * tr.v[i + 1]
         + (u3 - u2) * h * tr.mi[i + 1];
  }

  return t => {
    const out = {};
    for (const g of groups) {
      const lag = lagMap[g] || 0;
      const tg = lag ? clamp(t - lag * smoothstep(0, 3 * lag, t) * (1 - smoothstep(1 - 3 * lag, 1, t))) : t;
      out[g] = {};
      for (const f in tracks[g]) out[g][f] = sample(tracks[g][f], tg);
    }
    return out;
  };
}

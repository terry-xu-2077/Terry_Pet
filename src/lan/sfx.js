// Lightweight Web Audio SFX manager for TerryPet (Node-safe, autoplay-safe)
const MUTE_KEY = 'TerryPet.sfx.muted.v1';
const BASE_URL = '/assets/sfx/';
const embeddedSfx = typeof TERRY_OFFLINE_SFX === 'undefined' ? null : TERRY_OFFLINE_SFX;

const MEOW_KEYS = ['cat-meow', 'cat-meow-curious', 'cat-meow-drowsy'];
const ALL_KEYS = [
  ...MEOW_KEYS,
  'cat-purr',
  'duck-quack',
  'tennis-paw-hit',
  'tennis-bounce-single',
  'ui-click',
  'ui-confirm',
  'ui-panel-open',
  'ui-panel-close'
];

let audioCtx = null;
let outputGain;
const buffers = new Map();
const loading = new Map();
const lastPlayedAt = new Map();
let lastMeowIdx = -1;
let unlocked = false;
let muted = false;

try {
  if (typeof localStorage !== 'undefined') {
    muted = localStorage.getItem(MUTE_KEY) === '1';
  }
} catch {}

function getCtx() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
    outputGain = audioCtx.createGain();
    outputGain.gain.value = muted ? 0 : 1;
    outputGain.connect(audioCtx.destination);
  }
  return audioCtx;
}

async function loadBuffer(key) {
  if (buffers.has(key)) return buffers.get(key);
  if (loading.has(key)) return loading.get(key);
  const ctx = getCtx();
  if (!ctx) return null;

  const bytes = embeddedSfx
    ? Promise.resolve().then(() => Uint8Array.from(atob(embeddedSfx[key]), ch => ch.charCodeAt(0)).buffer)
    : fetch(`${BASE_URL}${key}.mp3`).then(r => (r.ok ? r.arrayBuffer() : null));
  const p = bytes
    .then(ab => (ab ? ctx.decodeAudioData(ab) : null))
    .then(buf => {
      if (buf) buffers.set(key, buf);
      loading.delete(key);
      return buf;
    })
    .catch(() => {
      loading.delete(key);
      return null;
    });

  loading.set(key, p);
  return p;
}

export function unlockSfx() {
  const ctx = getCtx();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  if (!unlocked) {
    unlocked = true;
    // Preload lightweight MP3 buffers in background after first user gesture
    for (const k of ALL_KEYS) loadBuffer(k);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === MUTE_KEY) updateMute(event.newValue === '1');
  });
  const onGesture = () => unlockSfx();
  window.addEventListener('pointerdown', onGesture, {passive: true});
  window.addEventListener('keydown', onGesture, {passive: true});
}

function playKey(key, {volume = 0.7, rate = 1, cooldownMs = 60} = {}) {
  if (muted || typeof window === 'undefined') return;
  const now = performance.now();
  const prev = lastPlayedAt.get(key) || 0;
  if (now - prev < cooldownMs) return;
  lastPlayedAt.set(key, now);

  const ctx = getCtx();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});

  const startBuf = buf => {
    if (!buf || muted) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, volume));
      src.connect(gain);
      gain.connect(outputGain);
      src.start(0);
    } catch {}
  };

  const cached = buffers.get(key);
  if (cached) {
    startBuf(cached);
  } else {
    loadBuffer(key).then(buf => {
      if (buf) startBuf(buf);
    });
  }
}

function updateMute(next) {
  muted = Boolean(next);
  if (outputGain) outputGain.gain.value = muted ? 0 : 1;
}

export const sfx = {
  isMuted() {
    return muted;
  },
  setMuted(next) {
    updateMute(next);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      }
    } catch {}
    return muted;
  },
  toggleMute() {
    return this.setMuted(!muted);
  },

  // Randomly pick 1 of 3 cat meow MP3s (avoiding immediate repeat)
  playMeow(volume = 0.72) {
    let idx = Math.floor(Math.random() * MEOW_KEYS.length);
    if (idx === lastMeowIdx && MEOW_KEYS.length > 1) {
      idx = (idx + 1 + Math.floor(Math.random() * (MEOW_KEYS.length - 1))) % MEOW_KEYS.length;
    }
    lastMeowIdx = idx;
    const rate = 0.96 + Math.random() * 0.09;
    playKey(MEOW_KEYS[idx], {volume, rate, cooldownMs: 260});
  },

  playQuack(volume = 0.68) {
    const rate = 0.95 + Math.random() * 0.11;
    playKey('duck-quack', {volume, rate, cooldownMs: 240});
  },

  playCall(kind, volume) {
    if (kind === 'quack') return this.playQuack(volume);
    if (kind !== 'croak') return this.playMeow(volume);
    if (muted || typeof window === 'undefined') return;
    const ctx = getCtx();
    if (!ctx || ctx.currentTime - (lastPlayedAt.get('croak') ?? -1) < 0.8) return;
    lastPlayedAt.set('croak', ctx.currentTime);
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    // Two short resonant pulses, aligned with the throat motion.
    for (const [delay, pitch, strength] of [[0.18, 245, 1], [0.74, 220, 0.72]]) {
      const t = ctx.currentTime + delay;
      const voice = ctx.createOscillator(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      voice.type = 'sawtooth';
      voice.frequency.setValueAtTime(pitch * 0.72, t);
      voice.frequency.exponentialRampToValueAtTime(pitch, t + 0.075);
      voice.frequency.exponentialRampToValueAtTime(pitch * 0.54, t + 0.28);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(660, t);
      filter.frequency.linearRampToValueAtTime(1080, t + 0.08);
      filter.frequency.linearRampToValueAtTime(470, t + 0.28);
      filter.Q.value = 3.2;
      gain.gain.setValueAtTime(0, t);
      for (let i = 0; i < 9; i++) {
        const pulse = (volume ?? 0.6) * strength * Math.sin((i + 1) * Math.PI / 10);
        gain.gain.linearRampToValueAtTime(pulse, t + i * 0.03 + 0.012);
        gain.gain.linearRampToValueAtTime(pulse * 0.4, t + i * 0.03 + 0.028);
      }
      gain.gain.linearRampToValueAtTime(0, t + 0.29);
      voice.connect(filter).connect(gain).connect(outputGain);
      voice.start(t);
      voice.stop(t + 0.3);
    }
  },

  playPurr(volume = 0.52) {
    playKey('cat-purr', {volume, rate: 0.98 + Math.random() * 0.04, cooldownMs: 3600});
  },

  playPawHit(intensity = 0.75) {
    const v = Math.max(0.24, Math.min(0.9, 0.28 + intensity * 0.6));
    const rate = 0.94 + Math.random() * 0.14;
    playKey('tennis-paw-hit', {volume: v, rate, cooldownMs: 95});
  },

  playBounce(intensity = 0.7) {
    const v = Math.max(0.18, Math.min(0.85, 0.22 + intensity * 0.62));
    const rate = 0.92 + Math.random() * 0.16;
    playKey('tennis-bounce-single', {volume: v, rate, cooldownMs: 85});
  },

  playClick() {
    playKey('ui-click', {volume: 0.5, rate: 0.98 + Math.random() * 0.04, cooldownMs: 40});
  },

  playConfirm() {
    playKey('ui-confirm', {volume: 0.65, rate: 1, cooldownMs: 120});
  },

  playPanelOpen() {
    playKey('ui-panel-open', {volume: 0.55, rate: 1, cooldownMs: 100});
  },

  playPanelClose() {
    playKey('ui-panel-close', {volume: 0.55, rate: 1, cooldownMs: 100});
  }
};

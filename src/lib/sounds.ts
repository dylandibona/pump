// Sound effect utilities for Pump.
//
// PR / set-complete cues are played via Web Audio API so they layer OVER
// background music/podcasts instead of taking exclusive control of the iOS
// audio session (which an HTMLAudioElement would do, causing Spotify to
// duck or pause on every set). If Web Audio is unavailable we fall back to
// an Audio element — degraded behavior but the sound still plays.

type SoundType =
  | 'setComplete'
  | 'prAchieved'
  | 'timerDone'
  | 'momentMilestone'
  | 'momentRare'
  | 'workoutStart'
  | 'workoutComplete'
  | 'intervalComplete';

// Sampled (file-backed) sounds. A cue may map to a POOL of takes — playSound
// picks one at random each fire so repeated cues don't go stale (the Dec 2026
// ElevenLabs pack shipped multiple keeper takes for some cues on purpose).
// The explosion is RESERVED for PRs — it used to be mapped to every type, so
// it fired on every set, every rest-timer finish, and every interval step.
// timerDone stays synthesized (see TONES).
const SAMPLE_SOUNDS: Partial<Record<SoundType, string | string[]>> = {
  // Chaotic sub-bass detonation, hand-trimmed to a 2.2s hit (ElevenLabs).
  prAchieved: '/pr-explosion.mp3',
  // Single distorted power chord through a tube amp — "set banked".
  setComplete: '/set-complete.mp3',
  // Milestone moments (Pass 3). MomentScreen plays them by path through
  // playSampleSound; listed here so preloadSound can warm the buffer first.
  momentMilestone: '/moment-milestone.mp3',
  momentRare: '/moment-rare.mp3',
  // Session bookends. Start is a random pool: a rising synthwave sting or one
  // of three 1987-turbo engine revs — sometimes synths, sometimes a turbo.
  workoutStart: [
    '/workout-start.mp3',
    '/workout-start-rev1.mp3',
    '/workout-start-rev2.mp3',
    '/workout-start-rev3.mp3',
  ],
  workoutComplete: '/workout-finish.mp3',
  // All interval rounds done — a two-bar metal riff, random take per fire.
  // Dedicated cue so the PR explosion stays PR-only and the Finish motif
  // isn't doubled when the session is finished right after.
  intervalComplete: [
    '/interval-complete-1.mp3',
    '/interval-complete-2.mp3',
    '/interval-complete-3.mp3',
    '/interval-complete-4.mp3',
  ],
};

// Resolve a cue to one concrete sample path (random pick from a pool).
function samplePath(type: SoundType): string | undefined {
  const entry = SAMPLE_SOUNDS[type];
  if (Array.isArray(entry)) return entry[Math.floor(Math.random() * entry.length)];
  return entry;
}

// Synth recipes for cues with no sample mapped — short, bright, Miami-neon.
// Two detuned voices through a lowpass with a fast pluck envelope reads as
// "80s synth" without an audio asset. Only timerDone remains synthesized;
// setComplete moved to a sample in the Dec 2026 pack (its old recipe was
// unreachable once the sample was mapped, so it was removed).
type ToneRecipe = { freqs: number[]; glideTo?: number; duration: number; type: OscillatorType };
const TONES: Partial<Record<SoundType, ToneRecipe>> = {
  // Gentler two-note "time's up" — softer than a set so the rest timer
  // doesn't feel as loud as logging work.
  timerDone: { freqs: [659.25], glideTo: 987.77, duration: 0.5, type: 'triangle' },
};

// Lazy AudioContext — created on first user gesture. iOS requires a gesture
// to unlock audio playback, so we defer creation until playSound is called
// (always from a tap: Add Set, Complete, etc.).
let audioContext: AudioContext | null = null;
const bufferCache = new Map<string, AudioBuffer>();
const pendingLoads = new Map<string, Promise<AudioBuffer | null>>();

type AudioCtor = typeof AudioContext;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (audioContext) return audioContext;
  const Ctor: AudioCtor | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    audioContext = new Ctor();
    installLifecycleListener();
    return audioContext;
  } catch {
    return null;
  }
}

// iOS suspends (and sometimes closes) the AudioContext when the app is
// backgrounded. Without this, every cue after returning plays into a dead
// context and is silently inaudible. Additive to the gesture-backed resume()
// calls inside playSound. Installed once, the first time a context exists.
let lifecycleListenerInstalled = false;

function installLifecycleListener(): void {
  if (lifecycleListenerInstalled || typeof document === 'undefined') return;
  lifecycleListenerInstalled = true;
  document.addEventListener('visibilitychange', handleVisibilityChange);
}

function handleVisibilityChange(): void {
  if (document.visibilityState !== 'visible') return;
  const ctx = audioContext;
  // Nothing played yet: the lazy path builds the context on the next gesture.
  if (!ctx) return;

  if (ctx.state === 'closed') {
    discardContext();
    return;
  }

  if (ctx.state === 'running') {
    probeOutput(ctx);
    return;
  }

  // Suspended, or WebKit's non-standard 'interrupted'. Resume without a gesture
  // may be refused; the next cue (always from a tap) retries via readyCtx().
  ctx
    .resume()
    .then(() => {
      if (ctx.state !== 'running') return;
      playSilentUnlock(ctx);
      probeOutput(ctx);
    })
    .catch(() => { /* refused without a gesture; readyCtx retries on the next tap */ });
}

// A closed context can't be reopened. Drop it so the next getCtx() builds a
// fresh one, and drop decoded buffers too: they were decoded by the old context.
function discardContext(): void {
  const old = audioContext;
  audioContext = null;
  contextStale = false;
  bufferCache.clear();
  pendingLoads.clear();
  if (old && old.state !== 'closed') void old.close().catch(() => { /* ignore */ });
}

// After an interruption WebKit can report a context as 'running' while its
// clock is frozen and nothing reaches the speaker. Every cue then plays into a
// dead pipe. A live context's currentTime always advances, so check it: if it
// hasn't moved, mark the context stale and the next tap rebuilds it.
let contextStale = false;
const PROBE_MS = 300;

function probeOutput(ctx: AudioContext): void {
  const start = ctx.currentTime;
  setTimeout(() => {
    if (audioContext !== ctx || ctx.state !== 'running') return;
    if (ctx.currentTime <= start) contextStale = true;
  }, PROBE_MS);
}

// The context every cue plays through. Called from tap handlers, so creating
// or resuming here counts as the user gesture iOS needs. Handles each way a
// context comes back from the background: closed or stale (rebuild),
// suspended or 'interrupted' (resume and reopen output).
function readyCtx(): AudioContext | null {
  let ctx = getCtx();
  if (!ctx) return null;
  if (ctx.state === 'closed' || contextStale) {
    discardContext();
    ctx = getCtx();
    if (!ctx) return null;
  }
  if (ctx.state !== 'running') {
    const resuming = ctx;
    resuming
      .resume()
      .then(() => { if (resuming.state === 'running') probeOutput(resuming); })
      .catch(() => { /* still refused; the next tap retries */ });
    playSilentUnlock(resuming);
  }
  return ctx;
}

// iOS won't reliably reopen output from resume() alone; a started source is
// what actually reopens the pipe. One silent frame through a zero gain does it.
function playSilentUnlock(ctx: AudioContext): void {
  try {
    const source = ctx.createBufferSource();
    source.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(0);
  } catch {
    // ignore
  }
}

async function loadBuffer(src: string): Promise<AudioBuffer | null> {
  const cached = bufferCache.get(src);
  if (cached) return cached;
  const pending = pendingLoads.get(src);
  if (pending) return pending;

  const ctx = getCtx();
  if (!ctx) return null;

  const p = (async () => {
    try {
      const response = await fetch(src);
      const arrayBuffer = await response.arrayBuffer();
      const buffer = await ctx.decodeAudioData(arrayBuffer);
      // The context may have been rebuilt mid-load; don't repopulate the new
      // context's cache with a buffer from the old one.
      if (audioContext === ctx) bufferCache.set(src, buffer);
      return buffer;
    } catch {
      return null;
    } finally {
      pendingLoads.delete(src);
    }
  })();

  pendingLoads.set(src, p);
  return p;
}

// HTMLAudioElement fallback — used only if Web Audio is unavailable. Will
// interrupt background audio on iOS; acceptable only as a last resort.
function playFallback(src: string, volume: number): void {
  try {
    const audio = new Audio(src);
    audio.volume = Math.max(0, Math.min(1, volume));
    void audio.play().catch(() => { /* autoplay blocked, fail silently */ });
  } catch {
    // ignore
  }
}

/**
 * Preload a sound (fetches + decodes into an AudioBuffer). Safe to call
 * multiple times — subsequent calls hit the cache.
 */
export function preloadSound(type: SoundType): void {
  if (typeof window === 'undefined') return;
  const entry = SAMPLE_SOUNDS[type];
  if (Array.isArray(entry)) entry.forEach((src) => void loadBuffer(src));
  else if (entry) void loadBuffer(entry);
  else getCtx(); // synth tone — just warm the AudioContext
}

/**
 * Play a sound effect using Web Audio so it mixes with background audio.
 * Sampled types play their decoded buffer (pools pick a random take per
 * fire); types with no sample mapped play a synthesized tone.
 * @param volume 0..1 — default 0.5
 */
export function playSound(type: SoundType, volume: number = 0.5): void {
  if (typeof window === 'undefined') return;
  const src = samplePath(type);
  // playSound is always invoked from a tap handler, so readyCtx's resume or
  // rebuild is gesture-backed. It used to resume only 'suspended', which left
  // an 'interrupted' or closed context (the usual state after the app was
  // backgrounded) silent for the rest of the session.
  const ctx = readyCtx();

  // No sample mapped → synthesize the tone (currently only timer-done).
  if (!src) {
    const recipe = TONES[type];
    if (ctx && recipe) playTone(ctx, recipe, volume);
    return;
  }

  if (!ctx) {
    playFallback(src, volume);
    return;
  }

  const buffer = bufferCache.get(src);
  if (buffer) {
    playBuffer(ctx, buffer, volume);
    return;
  }

  // Not decoded yet — kick off the load and play once it resolves. A slow
  // fetch means the cue fires late (or not at all on failure); subsequent
  // calls hit the cached buffer. Preloading at mount keeps this path rare.
  void loadBuffer(src).then(buf => {
    if (!buf || !audioContext) return;
    playBuffer(audioContext, buf, volume);
  });
}

/**
 * Play a sampled sound by its public path. Used by full-screen moments,
 * including plan-planted ones whose sound is an arbitrary asset path. Same Web
 * Audio path as the sampled cues above, so it mixes over music; if the file
 * can't be fetched or decoded it plays nothing.
 * @param volume 0..1, default 0.6
 */
export function playSampleSound(src: string, volume: number = 0.6): void {
  if (typeof window === 'undefined') return;
  const ctx = readyCtx();
  if (!ctx) {
    playFallback(src, volume);
    return;
  }
  const buffer = bufferCache.get(src);
  if (buffer) {
    playBuffer(ctx, buffer, volume);
    return;
  }
  void loadBuffer(src).then(buf => {
    if (!buf || !audioContext) return;
    playBuffer(audioContext, buf, volume);
  });
}

// Synthesize a short 80s-synth cue. Two slightly detuned oscillators per note
// through a lowpass + pluck envelope; an optional pitch glide adds the cheesy
// upward "blip". Mixes over background audio like the sampled path.
function playTone(ctx: AudioContext, recipe: ToneRecipe, volume: number): void {
  try {
    const now = ctx.currentTime;
    const { freqs, glideTo, duration, type } = recipe;
    const out = ctx.createGain();
    out.gain.value = Math.max(0, Math.min(1, volume));
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 4500;
    filter.connect(out);
    out.connect(ctx.destination);

    freqs.forEach((freq) => {
      [0, 7].forEach((detuneCents) => {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, now + duration * 0.7);
        osc.detune.value = detuneCents;
        const env = ctx.createGain();
        // Fast pluck: near-instant attack, exponential decay to silence.
        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(0.9 / freqs.length, now + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(env);
        env.connect(filter);
        osc.start(now);
        osc.stop(now + duration + 0.05);
      });
    });
  } catch {
    // Synthesis unavailable — fail silent (never fall back to the explosion).
  }
}

function playBuffer(ctx: AudioContext, buffer: AudioBuffer, volume: number): void {
  try {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(0);
  } catch {
    // If Web Audio throws at play-time, don't attempt fallback here —
    // HTMLAudioElement would interrupt music, defeating the point.
  }
}

/**
 * Trigger haptic feedback if available.
 */
export function vibrate(pattern: number | number[] = 50): void {
  if (typeof window === 'undefined') return;
  if ('vibrate' in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // ignore
    }
  }
}

/** Set completion feedback (sound + haptic). */
export function playSetCompleteFeedback(): void {
  playSound('setComplete', 0.4);
  vibrate(50);
}

/** PR achievement feedback (louder + longer haptic). */
export function playPRFeedback(): void {
  playSound('prAchieved', 0.6);
  vibrate([100, 50, 100]);
}

/** Session start cue — synthwave sting or an engine rev (random pool). */
export function playWorkoutStartFeedback(): void {
  playSound('workoutStart', 0.5);
  vibrate(60);
}

/** Session finish cue — the 5s victory motif. */
export function playWorkoutCompleteFeedback(): void {
  playSound('workoutComplete', 0.5);
  vibrate([80, 40, 80]);
}

/** All interval rounds done — metal riff (random take), lighter than a PR. */
export function playIntervalCompleteFeedback(): void {
  playSound('intervalComplete', 0.5);
  vibrate([80, 40, 80]);
}

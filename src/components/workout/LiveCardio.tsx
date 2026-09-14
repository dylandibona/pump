'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Heart, Play, Square, Check, Activity, Bike, Waves, Ship, Footprints } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useHeartRate } from '@/hooks/useHeartRate';
import { zoneForBpm, zoneIndexForBpm } from '@/lib/hr-zones';
import type { CardioActivity } from '@/lib/types';

// Live cardio session driven by the BLE heart-rate strap. Native-only (renders
// nothing on web — the manual logger below it remains the fallback). Flow:
// connect HR → pick activity → Start (stopwatch + live BPM, accumulating
// avg/max) → Stop, which banks the entry immediately → optional incline +
// distance refinement of that saved entry. The HR ride-along lands on the
// CardioEntry, so it flows to the coach via the session payload.
const ACTIVITIES: { value: CardioActivity; label: string; icon: React.ElementType }[] = [
  { value: 'run', label: 'RUN', icon: Activity },
  { value: 'bike', label: 'BIKE', icon: Bike },
  { value: 'swim', label: 'SWIM', icon: Waves },
  { value: 'row', label: 'ROW', icon: Ship },
  { value: 'elliptical', label: 'ELLIP', icon: Footprints },
  { value: 'walk', label: 'WALK', icon: Footprints },
];

// One HR curve sample every this many ticks (1 tick = 1 second).
const SAMPLE_EVERY_TICKS = 10;

// What Stop hands up to be persisted right away.
export interface LiveCardioLog {
  activity: CardioActivity;
  durationSec: number;
  avgHr?: number;
  maxHr?: number;
  zoneSeconds?: number[];
  hrSamples?: { t: number; bpm: number }[];
}

// Optional detail added to an already-saved entry. Only keys the user filled
// in are present, so nothing else on the entry is touched.
export interface LiveCardioDetails {
  distance?: number;
  incline?: number;
}

function fmt(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// Same optional-number rule as the manual cardio form: positive, else undefined.
function parsePositiveFloat(value: string): number | undefined {
  return parseFloat(value) > 0 ? parseFloat(value) : undefined;
}

export function LiveCardio({
  onLog,
  onRefine,
}: {
  // Persists the entry synchronously and returns its id.
  onLog: (entry: LiveCardioLog) => string | undefined;
  // Applies optional incline / distance to the saved entry.
  onRefine: (entryId: string, details: LiveCardioDetails) => void;
}) {
  const { supported, status, bpm, bpmRef, deviceName, connect, disconnect } = useHeartRate();
  const [activity, setActivity] = useState<CardioActivity>('run');
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [runningAvg, setRunningAvg] = useState<number | null>(null);
  // The entry Stop just banked, open for optional refinement. Losing this state
  // (navigate away, background, app kill) only skips the refinement; the entry
  // itself is already in storage.
  const [banked, setBanked] = useState<{ entryId: string; activity: CardioActivity; durationSec: number; avgHr?: number } | null>(null);
  const [inclineInput, setInclineInput] = useState('');
  const [distanceInput, setDistanceInput] = useState('');

  // Time-weighted HR accumulation (refs, so ticks don't re-render beyond the
  // stopwatch). Every tick credits the HELD bpm for one second: running sum +
  // tick count for the mean, one second to its zone, and a curve sample every
  // SAMPLE_EVERY_TICKS. A steady 140 for ten minutes counts for all 600
  // seconds, where the old change-driven effect counted it once.
  const startMsRef = useRef(0);
  const tickCountRef = useRef(0);
  const hrSumRef = useRef(0);
  const hrTicksRef = useRef(0);
  const hrMaxRef = useRef(0);
  const zoneSecRef = useRef<number[]>([0, 0, 0, 0, 0]);
  const hrSamplesRef = useRef<{ t: number; bpm: number }[]>([]);

  const connected = status === 'connected';

  // The single 1-second loop while recording: stopwatch + HR accumulation.
  // Keeps running if the strap drops; those seconds add time but no HR credit.
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      const t = Math.floor((Date.now() - startMsRef.current) / 1000);
      setElapsed(t);
      tickCountRef.current += 1;

      const held = bpmRef.current;
      if (held == null) return; // no reading yet, or strap dropped: credit nothing
      hrSumRef.current += held;
      hrTicksRef.current += 1;
      if (held > hrMaxRef.current) hrMaxRef.current = held;
      zoneSecRef.current[zoneIndexForBpm(held)] += 1;
      if (tickCountRef.current % SAMPLE_EVERY_TICKS === 0) {
        hrSamplesRef.current.push({ t, bpm: held });
      }
      setRunningAvg(Math.round(hrSumRef.current / hrTicksRef.current));
    }, 1000);
    return () => clearInterval(id);
  }, [recording, bpmRef]);

  const start = useCallback(() => {
    startMsRef.current = Date.now();
    tickCountRef.current = 0;
    hrSumRef.current = 0;
    hrTicksRef.current = 0;
    hrMaxRef.current = 0;
    zoneSecRef.current = [0, 0, 0, 0, 0];
    hrSamplesRef.current = [];
    setBanked(null);
    setElapsed(0);
    setRunningAvg(null);
    setRecording(true);
  }, []);

  const stop = useCallback(() => {
    setRecording(false);
    const durationSec = Math.max(1, Math.floor((Date.now() - startMsRef.current) / 1000));
    const avgHr = hrTicksRef.current > 0 ? Math.round(hrSumRef.current / hrTicksRef.current) : undefined;
    const maxHr = hrMaxRef.current > 0 ? hrMaxRef.current : undefined;
    const zoneSeconds = [...zoneSecRef.current];
    const hasZones = zoneSeconds.some((s) => s > 0);
    const hrSamples = hrSamplesRef.current.length > 0 ? [...hrSamplesRef.current] : undefined;
    // Bank the session first, synchronously, before any further UI. The
    // refinement step below can then never cost the workout.
    const entryId = onLog({ activity, durationSec, avgHr, maxHr, zoneSeconds: hasZones ? zoneSeconds : undefined, hrSamples });
    setElapsed(0);
    setInclineInput('');
    setDistanceInput('');
    setBanked(entryId ? { entryId, activity, durationSec, avgHr } : null);
  }, [activity, onLog]);

  // Only filled-in keys are sent, so an empty field never clears a value that
  // was set some other way (for example via the entry card's edit mode).
  const inclineAllowed = banked?.activity === 'walk' || banked?.activity === 'run';
  const refinedDetails: LiveCardioDetails = {};
  const refinedDistance = parsePositiveFloat(distanceInput);
  const refinedIncline = inclineAllowed ? parsePositiveFloat(inclineInput) : undefined;
  if (refinedDistance !== undefined) refinedDetails.distance = refinedDistance;
  if (refinedIncline !== undefined) refinedDetails.incline = refinedIncline;
  const hasDetails = Object.keys(refinedDetails).length > 0;

  const finishRefinement = () => {
    if (banked && hasDetails) onRefine(banked.entryId, refinedDetails);
    setBanked(null);
    setInclineInput('');
    setDistanceInput('');
  };

  if (!supported) return null;

  // ── Banked: the entry is saved; optionally add incline / distance. Shown even
  // if the strap dropped, and it never blocks the saved entry. ──
  if (banked) {
    return (
      <div
        className="rounded-2xl p-4 space-y-4"
        style={{ background: 'rgba(255,0,128,0.06)', border: '1px solid rgba(255,0,128,0.22)' }}
      >
        <div>
          <div className="flex items-center gap-2">
            <p className="font-display text-2xl tracking-wider tabular-nums leading-none" style={{ color: 'var(--pump-text)' }}>
              {banked.activity.toUpperCase()} · {fmt(banked.durationSec)}
            </p>
            <span
              className="inline-flex items-center gap-1 text-[10px] tracking-[0.1em] uppercase font-bold px-2 py-0.5 rounded-full text-white"
              style={{ background: 'var(--pump-cyan-deep)' }}
            >
              <Check className="w-3 h-3" />
              Saved
            </span>
          </div>
          <p className="text-[10px] tracking-[0.18em] uppercase font-bold mt-1" style={{ color: 'var(--pump-text-dim)' }}>
            {banked.avgHr != null ? `avg ${banked.avgHr} bpm · ` : ''}add incline or distance (optional)
          </p>
        </div>

        <div className={`grid gap-3 ${inclineAllowed ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {inclineAllowed && (
            <label className="block">
              <span className="text-[10px] tracking-[0.18em] uppercase font-bold block mb-1" style={{ color: 'var(--pump-text-dim)' }}>
                Incline (%)
              </span>
              <Input
                type="number"
                inputMode="decimal"
                step="0.5"
                value={inclineInput}
                onChange={(e) => setInclineInput(e.target.value)}
                placeholder="0"
                className="touch-target text-xl tabular-nums text-center"
              />
            </label>
          )}
          <label className="block">
            <span className="text-[10px] tracking-[0.18em] uppercase font-bold block mb-1" style={{ color: 'var(--pump-text-dim)' }}>
              Distance (mi)
            </span>
            <Input
              type="number"
              inputMode="decimal"
              step="0.01"
              value={distanceInput}
              onChange={(e) => setDistanceInput(e.target.value)}
              placeholder="0.0"
              className="touch-target text-xl tabular-nums text-center"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={finishRefinement}
          className="w-full flex items-center justify-center gap-2 rounded-2xl py-3 font-display tracking-wider text-white"
          style={{ background: 'var(--pump-grad-hot)', boxShadow: '0 8px 24px -8px rgba(255,0,128,0.55)' }}
        >
          <Check className="w-4 h-4" />
          {hasDetails ? 'ADD TO ENTRY' : 'DONE'}
        </button>
      </div>
    );
  }

  // ── Not connected and not recording: prompt to connect ──
  if (!connected && !recording) {
    return (
      <button
        type="button"
        onClick={() => void connect()}
        disabled={status === 'connecting'}
        className="w-full flex items-center justify-center gap-2 rounded-2xl py-3 font-display tracking-wider disabled:opacity-60"
        style={{ background: 'var(--pump-bg-input)', color: 'var(--pump-text)', border: '1px solid var(--pump-border-card)' }}
      >
        <Heart className="w-4 h-4" style={{ color: 'var(--pump-hot)' }} />
        {status === 'connecting' ? 'CONNECTING…' : 'CONNECT HR MONITOR'}
      </button>
    );
  }

  // ── Live session control. Stays mounted while recording even if the strap
  // drops, so Stop is always reachable. ──
  return (
    <div
      className="rounded-2xl p-4 space-y-4"
      style={{ background: 'rgba(255,0,128,0.06)', border: '1px solid rgba(255,0,128,0.22)' }}
    >
      {/* Live BPM + (when recording) elapsed */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <motion.div
            animate={connected ? { scale: [1, 1.18, 1] } : { scale: 1 }}
            transition={{ duration: bpm ? Math.max(0.4, 60 / bpm) : 1, repeat: connected ? Infinity : 0, ease: 'easeInOut' }}
            style={{ color: connected ? 'var(--pump-hot)' : 'var(--pump-text-dim)' }}
          >
            <Heart className="w-6 h-6" fill="currentColor" />
          </motion.div>
          <div>
            <div className="flex items-center gap-2">
              <p className="font-display text-3xl tabular-nums leading-none" style={{ color: 'var(--pump-text)' }}>
                {bpm ?? '—'} <span className="text-sm font-bold" style={{ color: 'var(--pump-text-dim)' }}>BPM</span>
              </p>
              {bpm != null && (
                <span
                  className="text-[10px] tracking-[0.1em] uppercase font-bold px-2 py-0.5 rounded-full text-white"
                  style={{ background: zoneForBpm(bpm).color }}
                >
                  Z{zoneForBpm(bpm).zone} {zoneForBpm(bpm).name}
                </span>
              )}
            </div>
            {connected ? (
              <button
                type="button"
                onClick={() => void disconnect()}
                className="text-[10px] tracking-[0.18em] uppercase font-bold mt-1"
                style={{ color: 'var(--pump-text-dim)' }}
              >
                {deviceName ?? 'HR monitor'} · disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void connect()}
                disabled={status === 'connecting'}
                className="text-[10px] tracking-[0.18em] uppercase font-bold mt-1 disabled:opacity-60"
                style={{ color: 'var(--pump-hot)' }}
              >
                {status === 'connecting' ? 'Reconnecting…' : 'HR disconnected · reconnect'}
              </button>
            )}
          </div>
        </div>
        {recording && (
          <div className="text-right">
            <p className="font-display text-3xl tabular-nums leading-none" style={{ color: 'var(--pump-hot)' }}>
              {fmt(elapsed)}
            </p>
            <p className="text-[10px] tracking-[0.18em] uppercase font-bold mt-1" style={{ color: 'var(--pump-text-dim)' }}>
              {activity} · avg {runningAvg ?? '—'}
            </p>
          </div>
        )}
      </div>

      {/* Activity picker (only before starting) */}
      {!recording && (
        <div className="grid grid-cols-3 gap-2">
          {ACTIVITIES.map((a) => {
            const Icon = a.icon;
            const active = activity === a.value;
            return (
              <button
                key={a.value}
                type="button"
                onClick={() => setActivity(a.value)}
                className="p-2 rounded-xl text-center transition-all"
                style={
                  active
                    ? { background: 'var(--pump-grad-hot)', color: '#fff' }
                    : { background: 'var(--pump-bg-input)', color: 'var(--pump-text-mid)', border: '1px solid var(--pump-border-card)' }
                }
              >
                <Icon className="w-5 h-5 mx-auto mb-1" />
                <span className="font-display text-xs tracking-wider">{a.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Start / Stop */}
      {recording ? (
        <button
          type="button"
          onClick={stop}
          className="w-full flex items-center justify-center gap-2 rounded-2xl py-3 font-display tracking-wider text-white"
          style={{ background: 'var(--pump-grad-hot)', boxShadow: '0 8px 24px -8px rgba(255,0,128,0.55)' }}
        >
          <Square className="w-4 h-4" fill="currentColor" />
          STOP &amp; SAVE
        </button>
      ) : (
        <button
          type="button"
          onClick={start}
          className="w-full flex items-center justify-center gap-2 rounded-2xl py-3 font-display tracking-wider text-white"
          style={{ background: 'var(--pump-grad-hot)', boxShadow: '0 8px 24px -8px rgba(255,0,128,0.55)' }}
        >
          <Play className="w-4 h-4" fill="currentColor" />
          START {activity.toUpperCase()}
        </button>
      )}
    </div>
  );
}

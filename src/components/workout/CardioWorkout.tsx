'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Activity, Bike, Waves, Ship, Dumbbell, Footprints, Plus, X, Pencil, Zap, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useWorkout } from '@/hooks/useWorkout';
import { getSession } from '@/lib/storage';
import { preloadSound } from '@/lib/sounds';
import { CardioActivity, CardioEntry, PlanSession, PlanIntervalSpec } from '@/lib/types';
import { planSlotKind, isStrengthSlot, formatIntervalSpec } from '@/lib/utils';
import { IntervalFlow } from './IntervalFlow';
import type { QueuedMoment } from '@/lib/milestones';
import { CardioSceneHeader } from './CardioSceneHeader';
import { LiveCardio } from './LiveCardio';
import { HR_ZONES, formatZoneSeconds } from '@/lib/hr-zones';
import { LucideIcon } from 'lucide-react';

interface CardioWorkoutProps {
  sessionId?: string;
  // Present when launched from a plan session whose slots are all cardio or
  // intervals. Drives the PROGRAMMED card and interval pre-fill only.
  planSession?: PlanSession | null;
  onComplete?: (result?: { moments?: QueuedMoment[] }) => void;
}

const ACTIVITY_OPTIONS: { value: CardioActivity; label: string; icon: LucideIcon }[] = [
  { value: 'run', label: 'RUN', icon: Activity },
  { value: 'bike', label: 'BIKE', icon: Bike },
  { value: 'swim', label: 'SWIM', icon: Waves },
  { value: 'row', label: 'ROW', icon: Ship },
  { value: 'elliptical', label: 'ELLIPTICAL', icon: Dumbbell },
  { value: 'walk', label: 'WALK', icon: Footprints },
];

// Duration + field helpers shared by the add form and the entry card's edit
// mode, so both read and write the same hours / min / sec shape.
function toTotalSeconds(hours: string, minutes: string, seconds: string): number {
  return (parseInt(hours) || 0) * 3600 + (parseInt(minutes) || 0) * 60 + (parseInt(seconds) || 0);
}

function splitDuration(totalSeconds: number): { hrs: number; mins: number; secs: number } {
  return {
    hrs: Math.floor(totalSeconds / 3600),
    mins: Math.floor((totalSeconds % 3600) / 60),
    secs: totalSeconds % 60,
  };
}

function formatTime(totalSeconds: number): string {
  const { hrs, mins, secs } = splitDuration(totalSeconds);
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function calculatePace(distance: number, durationSeconds: number): string {
  if (distance <= 0) return '--:--';
  const paceSeconds = durationSeconds / distance;
  const paceMins = Math.floor(paceSeconds / 60);
  const paceSecs = Math.round(paceSeconds % 60);
  return `${paceMins}:${paceSecs.toString().padStart(2, '0')}/mi`;
}

// Optional numeric field: a positive number, or undefined when blank or zero.
function parsePositiveFloat(value: string): number | undefined {
  return parseFloat(value) > 0 ? parseFloat(value) : undefined;
}

export function CardioWorkout({ sessionId, planSession, onComplete }: CardioWorkoutProps) {
  const {
    session,
    addCardioEntry,
    updateCardioEntry,
    removeCardioEntry,
    logInterval,
    completeSession,
    getSessionStats,
  } = useWorkout({ sessionId });

  // Warm the finish cue at session start (same parity as GymWorkout) — a
  // retry if the page-level preload's fetch failed, so the Finish tap plays
  // from cache instead of racing the network.
  useEffect(() => {
    preloadSound('workoutComplete');
  }, []);

  // Open on an empty session (logging is the only thing to do); start collapsed
  // when entries already exist, matching the post-add state. Read from storage
  // because useWorkout loads the session in an effect, after first render.
  const [showAddForm, setShowAddForm] = useState(
    () => !(sessionId && getSession(sessionId)?.cardio?.length),
  );
  const [selectedActivity, setSelectedActivity] = useState<CardioActivity>('run');
  // Cardio has no persisted session-name field; the cinematic header derives a
  // friendly default and lets it be renamed in-session (kept local — it's an
  // atmospheric label, not data the trainer needs).
  // Plan interval launcher: which programmed slot (if any) pre-fills the builder.
  const [showIntervalFlow, setShowIntervalFlow] = useState(false);
  const [intervalPrefill, setIntervalPrefill] = useState<{ name: string; spec?: PlanIntervalSpec | null } | null>(null);
  const [sessionName, setSessionName] = useState(planSession?.name ??'Today’s cardio');
  const [distance, setDistance] = useState('');
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');
  const [seconds, setSeconds] = useState('');
  const [incline, setIncline] = useState('');
  const [speed, setSpeed] = useState('');
  const [avgHr, setAvgHr] = useState('');
  const [maxHr, setMaxHr] = useState('');
  const [notes, setNotes] = useState('');

  const handleAddEntry = () => {
    const totalSecs = toTotalSeconds(hours, minutes, seconds);

    if (totalSecs > 0) {
      const distOrUndef = parsePositiveFloat(distance);
      const inclOrUndef = parsePositiveFloat(incline);
      const speedOrUndef = parsePositiveFloat(speed);
      const entry = addCardioEntry(selectedActivity, distOrUndef, totalSecs, notes || undefined, inclOrUndef, speedOrUndef);
      // Manual HR (for strap-less sessions; the live session fills these
      // automatically). Stored after creation so addCardioEntry stays unchanged.
      const avgHrNum = parseInt(avgHr) > 0 ? parseInt(avgHr) : undefined;
      const maxHrNum = parseInt(maxHr) > 0 ? parseInt(maxHr) : undefined;
      if (avgHrNum != null || maxHrNum != null) updateCardioEntry(entry.id, { avgHr: avgHrNum, maxHr: maxHrNum });
      setDistance('');
      setHours('');
      setMinutes('');
      setSeconds('');
      setIncline('');
      setSpeed('');
      setAvgHr('');
      setMaxHr('');
      setNotes('');
      setShowAddForm(false);
    }
  };

  const handleComplete = () => {
    // Cardio finishes evaluate milestones too (session count, streaks).
    const moments = completeSession();
    onComplete?.({ moments });
  };

  if (!session) return null;

  const stats = getSessionStats();

  // Prescribed cardio / intervals slots from the plan session (empty for
  // free-form cardio). Routed on kind; sets / targetReps are never read here.
  const programmedSlots = planSession?.exercises.filter((ex) => !isStrengthSlot(ex)) ?? [];

  // Totals for the cinematic header — the cardio banked so far.
  const totalDurationSec = session.cardio?.reduce((sum, e) => sum + (e.duration ?? 0), 0) ?? 0;
  const totalDistanceMi = session.cardio?.reduce((sum, e) => sum + (e.distance ?? 0), 0) ?? 0;
  // Eyebrow activity: the latest logged activity once entries exist, otherwise
  // whatever's selected in the picker (updates live as you choose).
  const headerActivity = session.cardio?.length
    ? session.cardio[session.cardio.length - 1].activity
    : selectedActivity;

  return (
    <div className="space-y-4 pb-24">
      {/* Cinematic scene header (mockup §05) — the cardio "moment". Replaces
          the old inline countdown/stopwatch card; entry durations are logged
          per-activity below and totaled into the hero timer here. */}
      <CardioSceneHeader
        activity={headerActivity}
        name={sessionName}
        onNameChange={setSessionName}
        totalDurationSec={totalDurationSec}
        totalDistanceMi={totalDistanceMi}
      />

      {/* Live cardio session driven by the BLE HR strap (native app only).
          Connect → Start → live BPM + stopwatch → Stop saves an entry with
          avg/max HR. The manual logger below remains the fallback. */}
      <LiveCardio
        onLog={({ activity, durationSec, avgHr, maxHr, zoneSeconds, hrSamples }) => {
          // Written on Stop, synchronously (mutate persists to storage), so the
          // session is banked before LiveCardio shows its refinement step.
          const entry = addCardioEntry(activity, undefined, durationSec);
          if (avgHr != null || maxHr != null || zoneSeconds || hrSamples) {
            updateCardioEntry(entry.id, { avgHr, maxHr, zoneSeconds, hrSamples });
          }
          // Collapse the add form like a manual add does, so its empty "0"
          // placeholders don't sit under the entry that was just saved.
          setShowAddForm(false);
          return entry.id;
        }}
        // Optional incline / distance added after Stop. LiveCardio sends only
        // the keys that were filled in, so HR fields stay untouched.
        onRefine={(entryId, details) => updateCardioEntry(entryId, details)}
      />

      {/* What the plan prescribed. Read-only for cardio (no auto-started
          timer); intervals slots open the builder pre-filled from intervalSpec. */}
      {programmedSlots.length > 0 && (
        <div className="glass rounded-2xl p-4 space-y-2">
          <p className="text-xs tracking-[0.2em] text-muted-foreground uppercase">
            PROGRAMMED
          </p>
          {programmedSlots.map((slot, i) =>
            planSlotKind(slot) === 'intervals' ? (
              <button
                key={`${slot.name}-${i}`}
                type="button"
                onClick={() => {
                  setIntervalPrefill({ name: slot.name, spec: slot.intervalSpec });
                  setShowIntervalFlow(true);
                }}
                className="w-full flex items-center justify-between gap-3 p-3 rounded-xl text-left bg-secondary/30 border border-[color:var(--pump-purple)]/30"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Zap className="w-4 h-4 shrink-0 text-[color:var(--pump-purple)]" />
                  <span className="font-display text-sm tracking-wider truncate">{slot.name.toUpperCase()}</span>
                </span>
                <span className="text-xs tabular-nums text-muted-foreground shrink-0">
                  {slot.intervalSpec ? formatIntervalSpec(slot.intervalSpec) : 'Build'} · START
                </span>
              </button>
            ) : (
              <div
                key={`${slot.name}-${i}`}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-secondary/30 border border-accent/20"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Activity className="w-4 h-4 shrink-0 text-accent" />
                  <span className="font-display text-sm tracking-wider truncate">{slot.name.toUpperCase()}</span>
                </span>
                <span className="text-xs tabular-nums text-muted-foreground shrink-0">
                  {slot.targetDurationMin != null ? `${slot.targetDurationMin} min programmed` : 'Programmed'}
                </span>
              </div>
            ),
          )}
        </div>
      )}

      {/* Intervals logged this session (plan intervals slots only reach here). */}
      {session.intervals?.map((iv) => (
        <div key={iv.id} className="pump-card pump-card--superset p-3 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[color:var(--pump-purple)]/14 flex items-center justify-center text-[color:var(--pump-purple)]">
            <Zap className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-display text-sm tracking-wider truncate">{iv.name.toUpperCase()}</p>
            <p className="text-[10px] tabular-nums tracking-wider text-[color:var(--pump-text-dim)]">
              {iv.sequence.blocks.map((b) => `[${b.steps.map((s) => s.duration + 's').join(' / ')}] × ${b.rounds}`).join(' + ')}
              {' · '}
              {Math.floor(iv.totalDuration / 60)}:{String(iv.totalDuration % 60).padStart(2, '0')}
            </p>
          </div>
          <Check className="w-4 h-4 text-[color:var(--pump-purple)] shrink-0" />
        </div>
      ))}

      {/* Existing Entries */}
      {session.cardio?.map((entry, index) => (
        <motion.div
          key={entry.id}
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: index * 0.1 }}
        >
          <CardioEntryCard
            entry={entry}
            onUpdate={(updates) => updateCardioEntry(entry.id, updates)}
            onRemove={() => removeCardioEntry(entry.id)}
          />
        </motion.div>
      ))}

      {/* Add Entry Form */}
      <AnimatePresence mode="wait">
        {showAddForm ? (
          <motion.div
            key="add-form"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="glass rounded-2xl overflow-hidden"
          >
            <div className="p-4 border-b border-white/5">
              <p className="text-xs tracking-[0.3em] text-muted-foreground uppercase">
                LOG ACTIVITY
              </p>
            </div>

            <div className="p-4 space-y-6">
              {/* Activity Selection */}
              <div>
                <p className="text-xs tracking-[0.2em] text-muted-foreground uppercase mb-3">
                  SELECT ACTIVITY
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {ACTIVITY_OPTIONS.map((option, index) => {
                    const IconComponent = option.icon;
                    return (
                      <motion.button
                        key={option.value}
                        onClick={() => setSelectedActivity(option.value)}
                        className={`relative p-4 rounded-xl text-center transition-all ${
                          selectedActivity === option.value
                            ? 'bg-accent/20 border-2 border-accent/50'
                            : 'bg-secondary/30 border-2 border-transparent hover:border-accent/30'
                        }`}
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: index * 0.05 }}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                      >
                        <motion.div
                          className={`flex justify-center mb-1 ${
                            selectedActivity === option.value ? 'text-accent' : 'text-muted-foreground'
                          }`}
                          animate={selectedActivity === option.value ? { scale: [1, 1.2, 1] } : {}}
                        >
                          <IconComponent className="w-8 h-8" />
                        </motion.div>
                        <span className={`font-display text-sm tracking-wider ${
                          selectedActivity === option.value ? 'text-accent' : 'text-muted-foreground'
                        }`}>
                          {option.label}
                        </span>
                        {selectedActivity === option.value && (
                          <motion.div
                            className="absolute inset-0 rounded-xl border-2 border-accent glow-hot"
                            layoutId="activityHighlight"
                            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                          />
                        )}
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              {/* Duration (required) */}
              <div>
                <label className="text-xs tracking-[0.2em] text-muted-foreground uppercase block mb-2">
                  TOTAL TIME
                </label>
                <div className="grid grid-cols-3 gap-3">
                  <div className="text-center">
                    <Input
                      type="number"
                      value={hours}
                      onChange={(e) => setHours(e.target.value)}
                      placeholder="0"
                      className="touch-target text-2xl tabular-nums text-center bg-background/50"
                    />
                    <span className="text-xs text-muted-foreground uppercase tracking-wider mt-1 block">
                      Hours
                    </span>
                  </div>
                  <div className="text-center">
                    <Input
                      type="number"
                      value={minutes}
                      onChange={(e) => setMinutes(e.target.value)}
                      placeholder="0"
                      className="touch-target text-2xl tabular-nums text-center bg-background/50"
                    />
                    <span className="text-xs text-muted-foreground uppercase tracking-wider mt-1 block">
                      Min
                    </span>
                  </div>
                  <div className="text-center">
                    <Input
                      type="number"
                      value={seconds}
                      onChange={(e) => setSeconds(e.target.value)}
                      placeholder="0"
                      className="touch-target text-2xl tabular-nums text-center bg-background/50"
                    />
                    <span className="text-xs text-muted-foreground uppercase tracking-wider mt-1 block">
                      Sec
                    </span>
                  </div>
                </div>
              </div>

              {/* Distance (optional for all; prominent for run) */}
              <div>
                <label className="text-xs tracking-[0.2em] text-muted-foreground uppercase block mb-2">
                  DISTANCE (MILES){selectedActivity !== 'run' && <span className="ml-2 normal-case tracking-normal text-muted-foreground/60">— optional</span>}
                </label>
                <Input
                  type="number"
                  step="0.01"
                  value={distance}
                  onChange={(e) => setDistance(e.target.value)}
                  placeholder="e.g., 3.1"
                  className="touch-target text-2xl tabular-nums text-center bg-background/50"
                />
              </div>

              {/* Incline — walk and run */}
              {(selectedActivity === 'walk' || selectedActivity === 'run') && (
                <div>
                  <label className="text-xs tracking-[0.2em] text-muted-foreground uppercase block mb-2">
                    INCLINE (%) <span className="normal-case tracking-normal text-muted-foreground/60">— optional</span>
                  </label>
                  <Input
                    type="number"
                    step="0.5"
                    value={incline}
                    onChange={(e) => setIncline(e.target.value)}
                    placeholder="e.g., 15"
                    className="touch-target text-2xl tabular-nums text-center bg-background/50"
                  />
                </div>
              )}

              {/* Speed — walk only */}
              {selectedActivity === 'walk' && (
                <div>
                  <label className="text-xs tracking-[0.2em] text-muted-foreground uppercase block mb-2">
                    SPEED (MPH) <span className="normal-case tracking-normal text-muted-foreground/60">— optional</span>
                  </label>
                  <Input
                    type="number"
                    step="0.1"
                    value={speed}
                    onChange={(e) => setSpeed(e.target.value)}
                    placeholder="e.g., 3.5"
                    className="touch-target text-2xl tabular-nums text-center bg-background/50"
                  />
                </div>
              )}

              {/* Heart rate (optional) — manual entry for strap-less sessions;
                  the live HR session fills these in automatically. */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs tracking-[0.2em] text-muted-foreground uppercase block mb-2">
                    AVG HR (OPTIONAL)
                  </label>
                  <Input
                    type="number"
                    inputMode="numeric"
                    value={avgHr}
                    onChange={(e) => setAvgHr(e.target.value)}
                    placeholder="bpm"
                    className="touch-target text-2xl tabular-nums text-center bg-background/50"
                  />
                </div>
                <div>
                  <label className="text-xs tracking-[0.2em] text-muted-foreground uppercase block mb-2">
                    MAX HR (OPTIONAL)
                  </label>
                  <Input
                    type="number"
                    inputMode="numeric"
                    value={maxHr}
                    onChange={(e) => setMaxHr(e.target.value)}
                    placeholder="bpm"
                    className="touch-target text-2xl tabular-nums text-center bg-background/50"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="text-xs tracking-[0.2em] text-muted-foreground uppercase block mb-2">
                  NOTES (OPTIONAL)
                </label>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="How did it feel? Weather, terrain, etc..."
                  className="min-h-[80px] bg-background/50"
                />
              </div>

              {/* Preview */}
              <AnimatePresence>
                {(parseInt(hours) || parseInt(minutes) || parseInt(seconds)) ? (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="p-4 rounded-xl bg-accent/10 border border-accent/20"
                  >
                    <p className="text-xs tracking-[0.2em] text-muted-foreground uppercase mb-2">
                      PREVIEW
                    </p>
                    <div className="flex items-baseline gap-2 flex-wrap">
                      {distance && (
                        <>
                          <span className="font-display text-4xl tabular-nums text-[color:var(--pump-cyan-deep)]">
                            {distance}
                          </span>
                          <span className="text-muted-foreground">mi ·</span>
                        </>
                      )}
                      <span className="font-display text-4xl tabular-nums text-[color:var(--pump-cyan-deep)]">
                        {formatTime(toTotalSeconds(hours, minutes, seconds))}
                      </span>
                      {incline && (
                        <span className="tabular-nums text-lg text-accent">· {incline}% incline</span>
                      )}
                    </div>
                    {distance && (
                      <p className="text-lg tabular-nums text-accent mt-1">
                        {calculatePace(parseFloat(distance), toTotalSeconds(hours, minutes, seconds))}
                      </p>
                    )}
                  </motion.div>
                ) : null}
              </AnimatePresence>

              <Button
                onClick={handleAddEntry}
                className="w-full h-14 font-display text-lg tracking-widest relative overflow-hidden group touch-target"
                size="lg"
                disabled={!(parseInt(hours) || parseInt(minutes) || parseInt(seconds))}
              >
                <span className="relative z-10">ADD ACTIVITY</span>
                <div aria-hidden className="absolute inset-0 animate-shimmer-sweep" />
              </Button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="add-button"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
          >
            <Button
              onClick={() => setShowAddForm(true)}
              variant="outline"
              className="w-full touch-target font-display text-lg tracking-wider border-dashed border-2 hover:border-accent/50 hover:bg-accent/5 transition-all"
              size="lg"
            >
              <Plus className="w-5 h-5 mr-2" />
              ADD ANOTHER ACTIVITY
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Session Stats */}
      {stats && 'totalDistance' in stats && session.cardio && session.cardio.length > 0 && (
        <motion.div
          className="glass rounded-2xl p-4"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <p className="text-xs tracking-[0.2em] text-muted-foreground uppercase mb-3 text-center">
            SESSION STATS
          </p>
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <p className="font-display text-4xl tabular-nums text-[color:var(--pump-cyan-deep)]">
                {stats.activityCount}
              </p>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">Activities</p>
            </div>
            <div>
              <p className="font-display text-4xl tabular-nums text-[color:var(--pump-cyan-deep)]">
                {(stats.totalDistance as number).toFixed(2)}
              </p>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">Miles</p>
            </div>
            <div>
              <p className="font-display text-4xl tabular-nums text-[color:var(--pump-cyan-deep)]">
                {formatTime(stats.totalDuration as number)}
              </p>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">Time</p>
            </div>
          </div>
        </motion.div>
      )}

      {/* Complete Button */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
      >
        <motion.button
          type="button"
          onClick={handleComplete}
          disabled={!session.cardio?.length && !session.intervals?.length}
          whileTap={{ scale: 0.98 }}
          className="w-full rounded-2xl py-4 text-white text-2xl touch-target disabled:opacity-50 transition-opacity"
          style={{
            fontFamily: 'var(--font-pacifico), cursive',
            background: 'var(--pump-grad-hot)',
            boxShadow: '0 8px 24px -8px rgba(255,0,128,0.55)',
          }}
        >
          Finish Workout
        </motion.button>
      </motion.div>

      {/* Interval builder + runner for programmed intervals slots. */}
      <IntervalFlow
        open={showIntervalFlow}
        onClose={() => setShowIntervalFlow(false)}
        initialSpec={intervalPrefill?.spec}
        initialName={intervalPrefill?.name}
        onComplete={(completed) => {
          logInterval(completed);
          setShowIntervalFlow(false);
        }}
      />
    </div>
  );
}

// Individual Cardio Entry Card
interface CardioEntryCardProps {
  entry: CardioEntry;
  onUpdate: (updates: Partial<CardioEntry>) => void;
  onRemove: () => void;
}

function CardioEntryCard({
  entry,
  onUpdate,
  onRemove,
}: CardioEntryCardProps) {
  const activityInfo = ACTIVITY_OPTIONS.find((a) => a.value === entry.activity);
  const IconComponent = activityInfo?.icon || Activity;

  // Inline edit state, seeded from the entry's current values each time edit
  // opens, so Cancel just closes it.
  const [isEditing, setIsEditing] = useState(false);
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');
  const [seconds, setSeconds] = useState('');
  const [distance, setDistance] = useState('');
  const [incline, setIncline] = useState('');
  const [speed, setSpeed] = useState('');
  const [notes, setNotes] = useState('');

  // Same activity rules as the add form: incline for walk and run, speed for walk.
  const showIncline = entry.activity === 'walk' || entry.activity === 'run';
  const showSpeed = entry.activity === 'walk';
  const editedTotalSecs = toTotalSeconds(hours, minutes, seconds);

  const beginEdit = () => {
    const { hrs, mins, secs } = splitDuration(entry.duration ?? 0);
    setHours(hrs ? String(hrs) : '');
    setMinutes(mins ? String(mins) : '');
    setSeconds(secs ? String(secs) : '');
    setDistance(entry.distance != null ? String(entry.distance) : '');
    setIncline(entry.incline != null ? String(entry.incline) : '');
    setSpeed(entry.speed != null ? String(entry.speed) : '');
    setNotes(entry.notes ?? '');
    setIsEditing(true);
  };

  const handleSave = () => {
    if (editedTotalSecs <= 0) return;
    // Send only the keys that changed. avgHr, maxHr, and zoneSeconds come from
    // the live HR path and must survive an edit untouched.
    const updates: Partial<CardioEntry> = {};
    if (editedTotalSecs !== entry.duration) updates.duration = editedTotalSecs;
    const nextDistance = parsePositiveFloat(distance);
    if (nextDistance !== entry.distance) updates.distance = nextDistance;
    if (showIncline) {
      const nextIncline = parsePositiveFloat(incline);
      if (nextIncline !== entry.incline) updates.incline = nextIncline;
    }
    if (showSpeed) {
      const nextSpeed = parsePositiveFloat(speed);
      if (nextSpeed !== entry.speed) updates.speed = nextSpeed;
    }
    const nextNotes = notes || undefined;
    if (nextNotes !== entry.notes) updates.notes = nextNotes;
    if (Object.keys(updates).length > 0) onUpdate(updates);
    setIsEditing(false);
  };

  return (
    <motion.div
      className="glass rounded-2xl p-4"
      whileHover={{ scale: 1.01 }}
      transition={{ duration: 0.2 }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <motion.div
            className="w-14 h-14 rounded-xl bg-accent/20 flex items-center justify-center text-accent"
            whileHover={{ scale: 1.1, rotate: 5 }}
          >
            <IconComponent className="w-7 h-7" />
          </motion.div>
          <div>
            <p className="font-display text-2xl tracking-wider text-foreground">
              {entry.activity.toUpperCase()}
            </p>
            {!isEditing && (
            <div className="flex items-center gap-2 text-sm flex-wrap">
              {entry.duration != null && (
                <span className="tabular-nums text-foreground">
                  {formatTime(entry.duration)}
                </span>
              )}
              {entry.distance != null && entry.duration != null && (
                <>
                  <span className="text-muted-foreground">·</span>
                  <span className="tabular-nums text-accent text-glow-hot">
                    {entry.distance} mi
                  </span>
                  <span className="text-muted-foreground">·</span>
                  <span className="tabular-nums text-accent">
                    {calculatePace(entry.distance, entry.duration)}
                  </span>
                </>
              )}
              {entry.incline != null && (
                <>
                  <span className="text-muted-foreground">·</span>
                  <span className="tabular-nums text-foreground">
                    {entry.incline}% incline
                  </span>
                </>
              )}
              {entry.speed != null && (
                <>
                  <span className="text-muted-foreground">·</span>
                  <span className="tabular-nums text-foreground">
                    {entry.speed} mph
                  </span>
                </>
              )}
              {entry.avgHr != null && (
                <>
                  <span className="text-muted-foreground">·</span>
                  <span className="tabular-nums" style={{ color: 'var(--pump-hot)' }}>
                    ♥ {entry.avgHr}{entry.maxHr != null ? `/${entry.maxHr}` : ''} bpm
                  </span>
                </>
              )}
            </div>
            )}
          </div>
        </div>
        <div className="flex items-center">
          <Button
            variant="ghost"
            size="sm"
            onClick={isEditing ? () => setIsEditing(false) : beginEdit}
            aria-label={isEditing ? 'Cancel editing entry' : 'Edit entry'}
            className="text-muted-foreground hover:bg-accent/10"
          >
            <Pencil className="w-4 h-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onRemove}
            className="text-destructive hover:bg-destructive/10"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Inline edit: replaces the read-only stat row with inputs in the add
          form's shape. Save commits only changed keys through onUpdate. */}
      {isEditing && (
        <div className="mt-4 space-y-4">
          <div>
            <label className="text-xs tracking-[0.2em] text-muted-foreground uppercase block mb-2">
              TOTAL TIME
            </label>
            <div className="grid grid-cols-3 gap-3">
              <div className="text-center">
                <Input
                  type="number"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  placeholder="0"
                  className="touch-target text-2xl tabular-nums text-center bg-background/50"
                />
                <span className="text-xs text-muted-foreground uppercase tracking-wider mt-1 block">
                  Hours
                </span>
              </div>
              <div className="text-center">
                <Input
                  type="number"
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  placeholder="0"
                  className="touch-target text-2xl tabular-nums text-center bg-background/50"
                />
                <span className="text-xs text-muted-foreground uppercase tracking-wider mt-1 block">
                  Min
                </span>
              </div>
              <div className="text-center">
                <Input
                  type="number"
                  value={seconds}
                  onChange={(e) => setSeconds(e.target.value)}
                  placeholder="0"
                  className="touch-target text-2xl tabular-nums text-center bg-background/50"
                />
                <span className="text-xs text-muted-foreground uppercase tracking-wider mt-1 block">
                  Sec
                </span>
              </div>
            </div>
          </div>

          <div>
            <label className="text-xs tracking-[0.2em] text-muted-foreground uppercase block mb-2">
              DISTANCE (MILES)
            </label>
            <Input
              type="number"
              step="0.01"
              value={distance}
              onChange={(e) => setDistance(e.target.value)}
              placeholder="e.g., 3.1"
              className="touch-target text-2xl tabular-nums text-center bg-background/50"
            />
          </div>

          {showIncline && (
            <div>
              <label className="text-xs tracking-[0.2em] text-muted-foreground uppercase block mb-2">
                INCLINE (%)
              </label>
              <Input
                type="number"
                step="0.5"
                value={incline}
                onChange={(e) => setIncline(e.target.value)}
                placeholder="e.g., 15"
                className="touch-target text-2xl tabular-nums text-center bg-background/50"
              />
            </div>
          )}

          {showSpeed && (
            <div>
              <label className="text-xs tracking-[0.2em] text-muted-foreground uppercase block mb-2">
                SPEED (MPH)
              </label>
              <Input
                type="number"
                step="0.1"
                value={speed}
                onChange={(e) => setSpeed(e.target.value)}
                placeholder="e.g., 3.5"
                className="touch-target text-2xl tabular-nums text-center bg-background/50"
              />
            </div>
          )}

          <div>
            <label className="text-xs tracking-[0.2em] text-muted-foreground uppercase block mb-2">
              NOTES (OPTIONAL)
            </label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="How did it feel? Weather, terrain, etc..."
              className="min-h-[80px] bg-background/50"
            />
          </div>

          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={() => setIsEditing(false)}
              className="flex-1 touch-target font-display tracking-wider"
            >
              CANCEL
            </Button>
            <Button
              onClick={handleSave}
              disabled={editedTotalSecs <= 0}
              className="flex-1 touch-target font-display tracking-wider"
            >
              SAVE
            </Button>
          </div>
        </div>
      )}

      {/* Time-in-zone bar (live sessions only) */}
      {entry.zoneSeconds && entry.zoneSeconds.some((s) => s > 0) && (() => {
        const total = entry.zoneSeconds!.reduce((a, b) => a + b, 0);
        return (
          <div className="mt-3">
            <div className="flex h-2 rounded-full overflow-hidden" style={{ background: 'var(--pump-bg-input)' }}>
              {entry.zoneSeconds!.map((sec, i) =>
                sec > 0 ? (
                  <div key={i} style={{ width: `${(sec / total) * 100}%`, background: HR_ZONES[i].color }} />
                ) : null,
              )}
            </div>
            <p className="text-[11px] tabular-nums mt-1.5" style={{ color: 'var(--pump-text-mid)' }}>
              {formatZoneSeconds(entry.zoneSeconds!)}
            </p>
          </div>
        );
      })()}

      {!isEditing && entry.notes && (
        <p className="text-sm text-muted-foreground mt-3 pl-18 italic">
          {entry.notes}
        </p>
      )}
    </motion.div>
  );
}

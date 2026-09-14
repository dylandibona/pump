// Milestone moments (Pass 3). A registry of lifetime and single-session
// milestones plus plan-planted moments, evaluated once when the user finishes a
// session with Finish (useWorkout.completeSession, for both GymWorkout and
// CardioWorkout). Never evaluated during render, on the Back auto-finish path,
// by the abandoned-session sweep, or when re-saving an already-finished session.
//
// localStorage:
//   pump-moment-<id>                       registry milestone fire-once key
//   pump-planted-moment-<rowVersion>-<id>  planted moment fire-once key. A separate
//                                          prefix, so a plan moment id can never
//                                          collide with a registry id; the plan row
//                                          version makes the same id in a new plan
//                                          version a new moment
//   pump-moments-initialized               one-time silent backfill sentinel
//   pump-moments-plan-version              plan version seen at the last evaluation
//                                          (drives the planted `plan:activated` trigger)
// Fire-once keys are written when a moment is shown, or silently by the backfill.
import type { MomentDescriptor } from '@/components/workout/MomentScreen';
import type { TrainerPlan, WorkoutSession } from './types';
import { getWorkoutData, getPlan, sessionVolume, hasLoggedData } from './storage';
import { getPlanRowVersion } from './plan-sync';
import { parseSessionDate } from './utils';

const MILESTONE_KEY_PREFIX = 'pump-moment-';
const PLANTED_KEY_PREFIX = 'pump-planted-moment-';

const milestoneKey = (id: string): string => `${MILESTONE_KEY_PREFIX}${id}`;
const plantedKey = (rowVersion: number, id: string): string => `${PLANTED_KEY_PREFIX}${rowVersion}-${id}`;
const INITIALIZED_KEY = 'pump-moments-initialized';
const PLAN_VERSION_KEY = 'pump-moments-plan-version';

// A training week counts toward a streak with this many completed sessions.
const STREAK_MIN_SESSIONS = 4;

// Planted moments that omit assets fall back to these.
const PLANTED_DEFAULT_BACKDROP = '/moment-rare.jpg';
const PLANTED_DEFAULT_SOUND = '/moment-milestone.mp3';

export interface QueuedMoment {
  key: string; // full fire-once localStorage key (registry or planted namespace)
  moment: MomentDescriptor;
}

// ── History summary: one pass over local history per evaluation ───────────

interface HistorySummary {
  lifetimeVolume: number; // same computation as the dashboard's "Lbs Moved"
  completedSessions: number; // completed sessions of any type with content (hasLoggedData)
  bestSessionVolume: number; // largest single completed session
  weekCounts: Map<number, number>; // completed sessions with content per Monday-start week
}

// Monday-start local calendar week, as a consecutive integer (adjacent weeks
// differ by exactly 1). Built from the session's calendar date, so DST and
// time zones can't shift a session into the wrong week. NaN for a bad date.
function weekIndex(date: string): number {
  const d = parseSessionDate(date);
  if (Number.isNaN(d.getTime())) return NaN;
  const daysSinceMonday = (d.getDay() + 6) % 7;
  const mondayDay = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() - daysSinceMonday) / 86_400_000;
  // Epoch day 0 is a Thursday, so every Monday sits at day ≡ 4 (mod 7).
  return Math.round((mondayDay - 4) / 7);
}

function summarizeHistory(sessions: WorkoutSession[], excludeId?: string): HistorySummary {
  let lifetimeVolume = 0;
  let completedSessions = 0;
  let bestSessionVolume = 0;
  const weekCounts = new Map<number, number>();
  for (const s of sessions) {
    if (s.id === excludeId) continue;
    const volume = sessionVolume(s);
    // Summed over every session, exactly as getWorkoutStats does, so this
    // number and the dashboard's can never disagree.
    lifetimeVolume += volume;
    // A content-free session isn't a workout (storage.hasLoggedData), so it
    // counts toward neither the session totals nor a streak week.
    if (!s.completed || !hasLoggedData(s)) continue;
    completedSessions++;
    if (volume > bestSessionVolume) bestSessionVolume = volume;
    const week = weekIndex(s.date);
    if (!Number.isNaN(week)) weekCounts.set(week, (weekCounts.get(week) ?? 0) + 1);
  }
  return { lifetimeVolume, completedSessions, bestSessionVolume, weekCounts };
}

// Consecutive qualifying weeks ending at (and including) `week`.
function streakEndingAt(weekCounts: Map<number, number>, week: number): number {
  if (Number.isNaN(week)) return 0;
  let weeks = 0;
  while ((weekCounts.get(week - weeks) ?? 0) >= STREAK_MIN_SESSIONS) weeks++;
  return weeks;
}

// Longest run of consecutive qualifying weeks anywhere in history.
function longestStreak(weekCounts: Map<number, number>): number {
  const qualifying = [...weekCounts.entries()]
    .filter(([, count]) => count >= STREAK_MIN_SESSIONS)
    .map(([week]) => week)
    .sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  for (let i = 0; i < qualifying.length; i++) {
    run = i > 0 && qualifying[i] === qualifying[i - 1] + 1 ? run + 1 : 1;
    if (run > best) best = run;
  }
  return best;
}

// ── Registry ───────────────────────────────────────────────────────────────

// What predicates read. At Finish, `sessionVolume` and `streakWeeks` describe
// the session just finished. For the silent backfill they are the history-wide
// best (largest single session, longest streak), which is what "already
// satisfied" means for those milestones.
export interface MilestoneContext {
  summary: HistorySummary;
  sessionVolume: number;
  streakWeeks: number;
}

interface Milestone {
  id: string;
  predicate: (ctx: MilestoneContext) => boolean;
  backdrop: string;
  wordmark?: string;
  wordmarkAlt?: string;
  copy?: string;
  headline?: (ctx: MilestoneContext) => string;
  sound: string;
}

const lbs = (value: number): string => `${Math.round(value).toLocaleString('en-US')} lbs`;

// Trigger table order is queue order.
export const MILESTONES: Milestone[] = [
  {
    id: 'volume-one-million',
    predicate: (ctx) => ctx.summary.lifetimeVolume >= 1_000_000,
    backdrop: '/moment-volume.jpg',
    wordmark: '/moment-one-million.png',
    wordmarkAlt: 'One million',
    headline: (ctx) => lbs(ctx.summary.lifetimeVolume),
    sound: '/moment-milestone.mp3',
  },
  {
    id: 'sessions-75',
    predicate: (ctx) => ctx.summary.completedSessions >= 75,
    backdrop: '/moment-sessions.jpg',
    copy: '75 Sessions',
    sound: '/moment-milestone.mp3',
  },
  {
    id: 'streak-four-weeks',
    predicate: (ctx) => ctx.streakWeeks >= 4,
    backdrop: '/moment-streak.jpg',
    wordmark: '/moment-on-fire.png',
    wordmarkAlt: 'On fire',
    headline: () => '4 weeks · 4 sessions each',
    sound: '/moment-milestone.mp3',
  },
  {
    id: 'session-volume-35k',
    predicate: (ctx) => ctx.sessionVolume >= 35_000,
    backdrop: '/moment-rare.jpg',
    copy: 'Biggest Day Yet',
    headline: (ctx) => lbs(ctx.sessionVolume),
    sound: '/moment-rare.mp3',
  },
  {
    id: 'sessions-100',
    predicate: (ctx) => ctx.summary.completedSessions >= 100,
    backdrop: '/moment-sessions.jpg',
    copy: '100 Sessions',
    sound: '/moment-milestone.mp3',
  },
  {
    id: 'streak-six-weeks',
    predicate: (ctx) => ctx.streakWeeks >= 6,
    backdrop: '/moment-rare.jpg',
    wordmark: '/moment-on-fire.png',
    wordmarkAlt: 'On fire',
    headline: () => '6 weeks straight',
    sound: '/moment-rare.mp3',
  },
];

function toDescriptor(m: Milestone, ctx: MilestoneContext): MomentDescriptor {
  return {
    backdrop: m.backdrop,
    wordmark: m.wordmark,
    wordmarkAlt: m.wordmarkAlt,
    copy: m.copy,
    headline: m.headline?.(ctx),
    sound: m.sound,
    dismissLabel: 'Dismiss milestone',
  };
}

// ── Storage helpers ────────────────────────────────────────────────────────

function readKey(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeKey(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable: nothing to persist
  }
}

function hasFired(key: string): boolean {
  try {
    return localStorage.getItem(key) != null;
  } catch {
    // If fire-once state can't be read, suppress rather than repeat a moment
    // on every session.
    return true;
  }
}

function markFired(key: string): void {
  writeKey(key, new Date().toISOString());
}

// Called by the host with a QueuedMoment's key when that moment actually
// appears on screen. A moment dropped before it shows keeps its key free, so a
// still-satisfied milestone is offered again at the next Finish.
export function markMomentShown(key: string): void {
  markFired(key);
}

// Identity of the active plan version: planId + JSON version + row version.
// Any change counts as a newly picked-up version. Empty when no plan is loaded.
function planVersionKey(plan: TrainerPlan | null): string {
  return plan ? `${plan.planId}|${plan.version}|${getPlanRowVersion()}` : '';
}

// ── Silent backfill ────────────────────────────────────────────────────────

// First evaluation after Pass 3 ships: every milestone already satisfied by the
// history BEFORE the session just finished is marked fired without showing.
// The session just finished is excluded, so a milestone it crosses still shows.
// The current plan version is recorded as the baseline so `plan:activated`
// doesn't fire for a plan picked up before this shipped. The sentinel is
// written last; if the run is interrupted, the next evaluation repeats it, and
// every write is idempotent.
function runSilentBackfill(sessions: WorkoutSession[], finishedId: string, plan: TrainerPlan | null): void {
  const summary = summarizeHistory(sessions, finishedId);
  const ctx: MilestoneContext = {
    summary,
    sessionVolume: summary.bestSessionVolume,
    streakWeeks: longestStreak(summary.weekCounts),
  };
  for (const m of MILESTONES) {
    if (m.predicate(ctx)) markFired(milestoneKey(m.id));
  }
  writeKey(PLAN_VERSION_KEY, planVersionKey(plan));
  writeKey(INITIALIZED_KEY, new Date().toISOString());
}

// ── Planted moments ────────────────────────────────────────────────────────

// Resolve a planted trigger. Unknown values (including non-strings) are ignored
// silently so a future trainer-side vocabulary can't break the app.
function plantedTriggerMatches(trigger: unknown, finished: WorkoutSession, planActivated: boolean): boolean {
  if (typeof trigger !== 'string') return false;
  if (trigger === 'always') return true;
  if (trigger === 'plan:activated') return planActivated;
  if (trigger.startsWith('session:')) {
    const planSessionId = trigger.slice('session:'.length);
    return planSessionId.length > 0 && finished.planSessionId === planSessionId;
  }
  return false;
}

// ── Evaluation ─────────────────────────────────────────────────────────────

// Evaluate everything a just-finished session unlocks. Reads fresh local
// history (the finished session is already saved) and the active plan. Returns
// the queue in order: registry milestones in table order, then planted moments
// in plan order. Never throws; any failure yields an empty queue.
export function evaluateFinishedSession(finished: WorkoutSession): QueuedMoment[] {
  try {
    const data = getWorkoutData();
    const plan = getPlan();

    if (readKey(INITIALIZED_KEY) == null) runSilentBackfill(data.sessions, finished.id, plan);

    const summary = summarizeHistory(data.sessions);
    const ctx: MilestoneContext = {
      summary,
      sessionVolume: sessionVolume(finished),
      streakWeeks: streakEndingAt(summary.weekCounts, weekIndex(finished.date)),
    };

    const queue: QueuedMoment[] = [];
    for (const m of MILESTONES) {
      const key = milestoneKey(m.id);
      if (!hasFired(key) && m.predicate(ctx)) queue.push({ key, moment: toDescriptor(m, ctx) });
    }

    const currentVersion = planVersionKey(plan);
    const planActivated = readKey(PLAN_VERSION_KEY) !== currentVersion;
    writeKey(PLAN_VERSION_KEY, currentVersion);

    // Planted keys live in their own namespace and carry the plan row version:
    // the same id in a new plan version is a new moment, and within one version
    // it still fires exactly once.
    const rowVersion = getPlanRowVersion();
    for (const planted of plan?.moments ?? []) {
      if (!planted || typeof planted.id !== 'string' || !planted.id) continue;
      const key = plantedKey(rowVersion, planted.id);
      if (hasFired(key) || queue.some((q) => q.key === key)) continue;
      if (!plantedTriggerMatches(planted.trigger, finished, planActivated)) continue;
      queue.push({
        key,
        moment: {
          backdrop: planted.backdrop || PLANTED_DEFAULT_BACKDROP,
          wordmark: planted.wordmark || undefined,
          copy: planted.copy || undefined,
          sound: planted.sound || PLANTED_DEFAULT_SOUND,
          dismissLabel: 'Dismiss moment',
        },
      });
    }

    return queue;
  } catch {
    return [];
  }
}

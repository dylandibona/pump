// Core workout types

export type WorkoutType = 'cardio' | 'gym';
export type CardioActivity = 'run' | 'bike' | 'swim' | 'row' | 'elliptical' | 'walk';

export interface CardioEntry {
  id: string;
  activity: CardioActivity;
  distance?: number;    // miles — optional
  duration?: number;    // seconds — optional
  incline?: number;     // % grade (treadmill, walk)
  speed?: number;       // mph (treadmill)
  notes?: string;
  avgHr?: number;       // BPM — average heart rate (live HR strap during a session)
  maxHr?: number;       // BPM — peak heart rate
  zoneSeconds?: number[]; // seconds spent in each HR zone (length 5, Z1..Z5) — live sessions only
  // HR curve: 10-second downsample, live sessions only; legacy entries have none.
  // t = whole seconds since start, bpm = the held reading at that tick.
  hrSamples?: { t: number; bpm: number }[];
}

export interface GymSet {
  reps: number;
  weight: number; // in lbs; 0 means bodyweight
  isWarmup?: boolean;
  isBodyweight?: boolean;
  isPlanned?: boolean; // true = placeholder slot from plan, not yet logged
}

// Per-exercise completion status. Auto-derived once at session completion
// from set completion alone (see storage.deriveExerciseStatus): skipped if no
// sets logged or <25% of planned sets, partial at 25-74%, completed at ≥75%.
// Load never downgrades an exercise; the load signal reaches the trainer
// through the BRIEF as "avg X vs target Y". User can override from the
// summary screen. 'substituted' is manual-only (mid-session swap, tracked via
// plannedName in a later wave).
export type ExerciseStatus = 'completed' | 'partial' | 'skipped' | 'substituted';

// Optional structured reason for partial/skipped status, captured via a
// one-tap picker on the summary screen. Gives the trainer signal without
// requiring post-workout typing.
export type ExerciseStatusReason =
  | 'crowded_gym'
  | 'equipment_unavailable'
  | 'form_issue'
  | 'pain'
  | 'out_of_time'
  | 'other';

export interface GymExercise {
  id: string;
  name: string;
  sets: GymSet[];
  notes?: string;
  restBetweenSets?: number; // in seconds
  supersetGroupId?: string; // exercises sharing this ID are displayed/done as a superset
  equipment?: 'barbell' | 'dumbbell' | 'cable' | 'machine' | 'bodyweight' | 'other';
  weightType?: 'total' | 'per_side'; // 'total' is default
  // Plan targets, captured at plan-preload time onto the logged exercise so
  // status auto-derivation and BRIEF display don't depend on the plan still
  // existing or being matchable. Absent for free-form exercises.
  plannedSets?: number;
  plannedWeight?: number;
  plannedReps?: string;
  // Completion status — set by deriveExerciseStatus at session completion,
  // optionally overridden on the summary screen.
  status?: ExerciseStatus;
  statusReason?: ExerciseStatusReason;
}

export interface WorkoutSession {
  id: string;
  date: string; // ISO date string
  type: WorkoutType;
  startTime: string; // ISO timestamp
  endTime?: string; // ISO timestamp
  cardio?: CardioEntry[];
  exercises?: GymExercise[];
  intervals?: CompletedInterval[]; // timed conditioning blocks (battle ropes, Tabata, EMOM)
  notes?: string;
  completed: boolean;
  // Post-workout "how did it feel" rating, 1 (terrible) – 5 (great). Set on
  // the summary screen; feeds the Supabase session row (feel_score) and the
  // BRIEF. Optional — absent until the user rates it.
  feelScore?: number;
  // Stable client-generated UUID, minted once when the session STARTS and held
  // for its lifetime. Sent as `client_session_id` on the Supabase write so a
  // double-fire / retry hits the partial unique index and dedups to one row.
  clientSessionId?: string;
  // Names of exercises that set a new PR / first baseline this session, as
  // detected live by useWorkout. Persisted (small — just names) so the
  // Supabase reconciliation sweep can regenerate the BRIEF with PR highlights
  // without the live hook state. Absent for sessions finished outside the
  // normal flow (e.g. Back-button auto-finish).
  prSummary?: { prs: string[]; baselines: string[] };
  // ID of the PlanSession this session was launched from. Captured at
  // startSession time so plan rotation (getNextPlanSession) can match
  // deterministically instead of heuristically comparing exercise names.
  // Legacy sessions predating this field omit it and fall through to the
  // name-based heuristic for backward compat.
  planSessionId?: string;
}

// Interval builder — timed conditioning sequences.
//
// A sequence is an ordered list of blocks. Each block is a step sequence
// repeated `rounds` times. This shape supports single work/rest pairs,
// Tabata (1 block with 2 steps × 8 rounds), EMOM (1 block, 1 step × N
// rounds with rest implied by cycle), and compound programs (multiple
// blocks — e.g. warmup + Tabata + cooldown).
export interface IntervalStep {
  id: string;
  label: string;    // "Work" | "Rest" | user-provided
  duration: number; // seconds
}

export interface IntervalBlock {
  id: string;
  steps: IntervalStep[];
  rounds: number;   // steps[] repeat this many times
}

export interface IntervalSequence {
  name?: string;
  blocks: IntervalBlock[];
}

export interface CompletedInterval {
  id: string;
  name: string;
  sequence: IntervalSequence;
  totalDuration: number; // programmed duration in seconds (sum of step × rounds × blocks)
  completedAt: string;   // ISO timestamp
}

// A PR is the heaviest weight performed for a qualifying set (reps >= MIN_PR_REPS,
// see storage.ts). Comparison is by `weight` only — a matching weight does not
// upgrade the PR, and higher e1RM at a lower weight does not count. e1rm is
// kept for informational display (BRIEF) but is not the comparison field.
export interface PersonalRecord {
  exerciseName: string;
  weight: number;           // authoritative PR field — comparison is by weight
  reps: number;             // reps of the PR-setting set (>= MIN_PR_REPS)
  e1rm: number;             // estimated 1RM (Epley) — informational only
  previousWeight?: number;  // weight this PR beat, for "prev:" display in BRIEF
  previousReps?: number;    // reps of the beaten PR set
  date: string;
  sessionId: string;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  type: WorkoutType;
  exercises?: Omit<GymExercise, 'id'>[];
  cardio?: Omit<CardioEntry, 'id'>[];
  createdAt: string;
}

export interface ExerciseHistory {
  exerciseName: string;
  entries: {
    date: string;
    sessionId: string;
    sets: GymSet[];
  }[];
}

export interface TimerState {
  type: 'rest' | 'general';
  mode: 'countdown' | 'countup';
  duration: number; // target duration in seconds
  remaining: number; // current remaining/elapsed in seconds
  isRunning: boolean;
  label?: string;
}

// Exercise library types
export interface ExerciseInfo {
  name: string;
  muscleGroups: string[];
  equipment?: string[];
  tips?: string;
}

// PUMP OS — PLAN types (loaded from TRAINER)

// What a plan slot prescribes. Absent (or null) means 'strength': every plan
// through v17 omits it, and the validator never writes a default, so readers
// must treat absent as strength. Inert until Pass 2 routes on it.
export type PlanExerciseKind = 'strength' | 'cardio' | 'intervals';

// Flat interval prescription for kind 'intervals'. Kept simpler than
// IntervalSequence on purpose; Pass 2 maps it across.
export interface PlanIntervalSpec {
  workSec: number;
  restSec: number;
  rounds: number;
}

export interface PlanExercise {
  name: string;
  sets: number; // required for strength; normalized to 0 when a cardio/intervals slot omits it
  targetReps: string; // "10-12" or "10"; normalized to "" when a cardio/intervals slot omits it
  targetWeight?: number; // undefined or 0 = bodyweight
  isBodyweight?: boolean;
  notes?: string;
  supersetWith?: string | null; // exercise name
  equipment?: 'barbell' | 'dumbbell' | 'cable' | 'machine' | 'bodyweight' | 'other';
  weightType?: 'total' | 'per_side';
  kind?: PlanExerciseKind | null; // absent or null = 'strength'
  targetDurationMin?: number | null; // kind 'cardio': prescribed duration in minutes
  intervalSpec?: PlanIntervalSpec | null; // kind 'intervals': work / rest / rounds
}

// A plan-authored reward moment (registry consumed by Pass 3). The validator
// preserves unknown keys on each moment, so Pass 3 can enrich moments without
// another schema change. Inert until Pass 3.
export interface PlanMoment {
  id: string; // unique within the plan; doubles as the fire-once key
  trigger: string; // opaque; the Pass 3 engine owns this vocabulary
  backdrop?: string | null; // public asset path
  wordmark?: string | null; // public asset path
  copy?: string | null; // Pacifico line, used when there is no wordmark
  sound?: string | null; // public asset path
  [key: string]: unknown;
}

export interface PlanSession {
  id: string;
  name: string;
  exercises: PlanExercise[];
}

export interface TrainerPlan {
  planId: string;
  name: string;
  version: number;
  createdDate: string;
  blockType?: string;
  weeklyStructure?: string[]; // ordered session names for rotation
  progressionScheme?: string;
  sessions: PlanSession[];
  trainerNotes?: string;
  moments?: PlanMoment[] | null; // reward moment registry; inert until Pass 3
}

// Storage data structure
export interface WorkoutData {
  sessions: WorkoutSession[];
  personalRecords: PersonalRecord[];
  templates: WorkoutTemplate[];
  settings: UserSettings;
}

export interface UserSettings {
  defaultRestTime: number; // in seconds
  weightUnit: 'lbs' | 'kg';
  distanceUnit: 'miles' | 'km';
}

// ── Health: blood pressure (non-workout) ─────────────────────────────────
// How recently BP meds were taken, captured as quick-tap buckets (no typing).
export type BPMedTimingBucket = 'lt1h' | '1to3h' | '3to6h' | '6to12h' | 'gt12h' | 'not_today';

export interface BPReading {
  id: string;
  measuredAt: string;   // ISO timestamp (time of day + date)
  systolic: number;     // mmHg
  diastolic: number;    // mmHg
  pulse?: number;       // bpm (optional)
  onMeds: boolean;      // on BP meds when measured
  medName?: string;     // e.g. 'lisinopril 10mg'
  medTakenAgo?: BPMedTimingBucket; // only when onMeds
  notes?: string;
}

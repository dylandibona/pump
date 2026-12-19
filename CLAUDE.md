@AGENTS.md

# PUMP — Claude Code Context

## What this app is
A mobile-first PWA workout tracker for Dylan's personal use, deployed at
**pump.dylandibona.com**. It is one half of the **PUMP OS** — a training system
where a Claude Health Project acts as a remote trainer and this app acts as the
gym executor. The trainer side lives in the DD Health Claude Project (its
instructions define coach behavior) and the DD Health Supabase database (all
data). The old `trainer-os/` docs were retired and moved out of this repo.

## Architecture in one line
Next.js 16 App Router **static export** (`output: 'export'` → `out/`),
offline-first client (all data in localStorage), cloud layer is **Supabase**
(DD Health project — auth, plan, session, PR, BP). **Upstash sync retired** (the
static export can't host the `/api/data` route handler; `sync.ts` is now an inert
shim). The same static build deploys to Vercel as the PWA **and** bundles into a
Capacitor native iOS app (for COROS BLE heart-rate — in progress).

## Design / look & feel
See **`DESIGN.md`** at the project root for the Volume System (the current
design philosophy). `MOCKUP_AUDIT.md` is the living punch list of what's
shipped vs. open. The mockup gallery is at `/mockup` (dev route); the design
token reference is at `/design` (dev route). v1 *Miami Heat Wave* is archived
at `_archive/DESIGN_SYSTEM_v1.md`.

## Key files to know

### Data + state
- `src/lib/types.ts` — all data types incl. PUMP OS types. `PersonalRecord`
  carries `e1rm` + `previousWeight`/`previousReps`. `WorkoutSession` carries
  `feelScore` + `prSummary` (for the Supabase session write).
- `src/lib/storage.ts` — localStorage operations + plan storage + PR commit
  logic. Exports `computeE1RM` (Epley) and `isWorkingSet`. PRs commit once at
  completion via `finalizePRs`. Session finalization helpers:
  `finalizeSession`, `finishOrDiscardSession`, `finalizeAbandonedSessions`,
  `dissolveBrokenSupersets`, `sessionDurationMin`. **Exercise status** is derived
  exactly once, by `deriveExerciseStatus` inside `finalizeSession` (the only other
  write is the user override on `SessionSummary`). It measures set completion
  only: skipped (no logged sets or <25%), partial (25-74%), completed (>=75%, or
  any work on a free-form exercise). Load never downgrades status, so training
  lighter than programmed stays completed; instead `brief.ts` appends
  `(avg X vs target Y)` to the exercise line when average working-set weight is
  outside 90-110% of `plannedWeight`. `exportData()` / `importMergeData()`
  back the dashboard EXPORT / IMPORT buttons — import unions a backup into local
  via `mergeEnvelopes` (safe, full fidelity), the cross-device restore path since
  localStorage is per-container (Safari vs installed PWA). EXPORT branches on
  `Capacitor.isNativePlatform()` (in `Dashboard.handleExport`; `exportData()`
  itself is unchanged): web keeps the Blob + `<a download>` file download;
  native copies the JSON to the clipboard (`navigator.clipboard.writeText`)
  and confirms "Copied N sessions", or says plainly when the clipboard is
  unavailable or the write throws. `<a download>` is inert in iOS WKWebView, so
  the download path silently did nothing inside the Capacitor app. Both paths
  confirm on the dashboard status line: native with the clipboard result, web
  with "Downloading N sessions as pump-backup-DATE.json" (worded as
  "Downloading" because the page can't see whether the browser saved the file).
  `getWorkoutData()` has a module-level `_dataCache` so the JSON.parse +
  normalize pass only runs once per write cycle (invalidated by `saveWorkoutData`).
  Bodyweight PRs (`weight=0, e1rm=0`) are guarded with `typeof !== 'number'`
  (not `> 0`) to avoid an infinite re-compute-and-write loop on every load.
  `sessionVolume(session)` is the one volume formula (working sets of a gym
  session), shared by `getWorkoutStats` (dashboard Lbs Moved) and the volume
  milestones so the two numbers can never disagree.
  **What counts as a workout: `hasLoggedData(session)`.** True when the session
  has at least one exercise with a logged set (planned placeholders excluded),
  at least one cardio entry, or at least one logged interval. It is the one
  definition, shared by session finalization and by every workout count:
  `getWorkoutStats` totals (`totalSessions` / `gymSessions` / `cardioSessions`),
  `getRecentSessions` (dashboard recent rows + Last Session card), the
  `WorkoutHistory` list, banner, and month groups, and the milestone session
  counts (`summarizeHistory`). Content-free sessions stay in localStorage and
  Supabase untouched; they're only left out of counts and lists. They
  contribute zero volume, so `sessionVolume` totals are unaffected.
  `getWorkoutStats().storedSessions` is the raw count of every stored session
  (the set EXPORT carries), used only by the dashboard backup row.
- `src/lib/utils.ts` — pure helpers including `parseSessionDate` (avoids the
  UTC-rolling bug on YYYY-MM-DD strings) and **`sessionLabel(s, plan)`** — the
  one canonical display name for a session (prefers plan-session name via
  `planSessionId`, falls back to capitalized type). Used by Dashboard recent
  rows, History list, and Session detail. Also the plan-slot helpers:
  `planSlotKind` (absent or null = strength), `isStrengthSlot`,
  `isNonStrengthSession` (every slot cardio / intervals, the cardio-surface
  routing test), `formatIntervalSpec` ("30s / 90s × 6"), `intervalSpecSeconds`.
- `src/lib/exercises.ts` — exercise library + `normalizeExerciseName()`. One
  source of truth applied at every entry point so names like "Curl standing
  curl" → "Standing Curl" canonicalize on write.
- `src/lib/brief.ts` — generates the trainer BRIEF from a session (resolves
  plan session by `planSessionId`).
- `src/lib/sounds.ts` — Web Audio API playback (sounds mix over music instead
  of ducking iOS audio session). **Explosion (`prAchieved`) is reserved for
  PRs only** — it used to be mapped to every cue, so it detonated on every set/
  rest-timer/interval. **Dec 2026 ElevenLabs pack:** `prAchieved` is
  `/pr-explosion.mp3` (chaotic sub-bass detonation, hand-trimmed to 2.2s);
  `setComplete` (`/set-complete.mp3`) is now a single distorted tube-amp power
  chord; `timerDone` stays a synthesized tone (`playTone` / `TONES`). Two
  session bookend cues: `workoutStart` (fired in `page.handleStartWorkout`,
  inside the Let's Go tap) and `workoutComplete` (fired in
  `page.handleWorkoutComplete` on real finishes only — never on an edit
  re-save). `SAMPLE_SOUNDS` entries may be a **pool** (`string[]`) and
  `playSound` picks a random take per fire; `workoutStart` is a 4-take pool
  (synthwave sting + three 1987-turbo engine revs) and `intervalComplete` is a
  4-take metal-riff pool fired when all interval rounds finish (replacing the
  old PR-explosion misfire there — the explosion is PR-only). The cockpit
  rest-timer completion plays the soft synthesized `timerDone`, not the
  set-banked chord. Bench takes (spare explosion) live in
  `assets/12-19-26/sounds/`. Sample types decode to
  an `AudioBuffer`; tone types synthesize — the synth also stands in as a
  silent-safe fallback.
  **Background lifecycle:** iOS suspends, interrupts, or closes the
  AudioContext when the app is backgrounded, and can also leave it reporting
  `running` with a frozen clock and no output. Every cue gets its context from
  **`readyCtx()`**, which runs inside the tap handler (so it counts as the
  gesture iOS needs): a `closed` or stale context is discarded
  (`discardContext`, which also clears `bufferCache` / `pendingLoads`) and
  rebuilt; any non-`running` state (`suspended` or WebKit `interrupted`) gets
  `resume()` plus a silent one-frame buffer to reopen output. The old code
  resumed only `suspended`, so after backgrounding every cue played into an
  `interrupted` or closed context and stayed silent. A one-time
  `visibilitychange` listener also acts on return to foreground (resume,
  discard if closed) and runs **`probeOutput`**: if a `running` context's
  `currentTime` hasn't advanced 300ms later, it's marked stale and the next
  tap rebuilds it. `loadBuffer` won't cache a buffer decoded by a context that
  was replaced mid-load. Web-event only, no Capacitor dependency.
  **Moment sounds (Pass 3):** `momentMilestone` (`/moment-milestone.mp3`) and
  `momentRare` (`/moment-rare.mp3`) are sampled entries in `SAMPLE_SOUNDS`
  (preloaded at Finish when moments are queued). `playSampleSound(path)` plays
  any sampled file by path through the same Web Audio loader; `MomentScreen`
  uses it, so plan-planted sound paths work too.

### Cloud / sync
- `src/lib/supabase.ts` — browser client (`@supabase/supabase-js`).
  `isSupabaseConfigured` gates everything; never constructs a client without
  env vars.
- `src/lib/plan-sync.ts` — `fetchActivePlan()` pulls the active plan from the
  Supabase `plans` table (where `is_active`), validates, saves to the
  `dylan-workout-plan` key. Primary plan path; PlanLoader paste is the
  fallback. Freshness is checked via the row-level `version` integer (NOT the
  JSON blob's internal `"version"` field, which the trainer may forget to bump).
  The last-seen row version is stored separately in `pump-plan-row-version`
  localStorage key so it survives `validateAndNormalizePlan` without mutation.
  **Widened plan contract (schema step; `kind` / `targetDurationMin` /
  `intervalSpec` are read as of Pass 2, `moments` is read by the Pass 3 moment
  engine in `milestones.ts`; `getPlanRowVersion()` exposes the row version to it):**
  `PlanExercise` has an optional `kind` (`'strength' | 'cardio' | 'intervals'`;
  absent or null means strength and is never written as a default) plus
  `targetDurationMin` (cardio) and a flat `intervalSpec { workSec, restSec,
  rounds }` (intervals). `TrainerPlan` has an optional `moments` registry
  (`id`, opaque `trigger`, optional `backdrop` / `wordmark` / `copy` / `sound`;
  unknown keys preserved). `plan-validation.ts` branches on kind: strength
  rules are unchanged, cardio/intervals slots may omit `sets` / `targetReps` /
  `targetWeight`. All fields are optional and nullable, and v17 normalizes
  identically to before. A cardio / intervals slot normalizes to `sets: 0` and
  `targetReps: ''` on purpose: readers route on `kind` (via `utils.planSlotKind`)
  BEFORE reading `sets` / `targetReps`, and never treat a zero-set slot as
  malformed.
- `src/lib/session-sync.ts` — `pushUnsyncedSessions()` reconciliation sweep.
  Single-flight guard prevents concurrent double-fires. `client_session_id`
  (UUID minted on session start) is the idempotency key — duplicate writes
  hit the partial unique index, caught as `23505` and marked synced (first
  complete write wins, no second row). Native `GymExercise[]` shape preserved.
  Each row also carries a **`payload jsonb`** = the COMPLETE `WorkoutSession`
  (native client shape), so the coach gets cardio + intervals + notes
  structurally, not just as prose in `raw_brief` (the shaped columns are lossy).
  Additive + nullable; legacy rows have null payload.
  `pullRemoteSessions()` has an explicit `.limit(500)` so Supabase's silent
  1000-row truncation is visible and bounded.
- `src/lib/prs-sync.ts` — fetches the **curated `prs` Supabase table** (clean
  exercise / weight / reps / unit / kind / achieved_on). Cached locally for
  instant first paint. Dashboard Records read from here; local PersonalRecord
  store is kept only for in-session "NEW BEST" detection (labeled "best",
  not "PR", to avoid the offline latency gap).
- `src/lib/bp-sync.ts` — `pushUnsyncedBP()` mirror for blood-pressure
  readings → Supabase `bp_readings`. Has a `bpSweepInFlight` single-flight
  guard (same pattern as session-sync) to prevent concurrent dashboard-load
  + window.focus triggers from double-inserting the same reading.
- `src/components/auth/AuthGate.tsx` — wraps the app in `layout.tsx`.
  **Hard-gates** behind email login when `NEXT_PUBLIC_SUPABASE_*` are set; falls
  through (ungated, localStorage-only) when unset. **Two-phase, CODE-ONLY
  sign-in: email → 6-digit code (no magic link).** `signInWithOtp({ email,
  options: { shouldCreateUser: false } })` emails the code; the user types it and
  `verifyOtp({ email, token, type: 'email' })` completes sign-in *in this view*.
  This is the PWA-correct path — a tapped magic link opens in Safari, whose
  storage jar is separate from the installed standalone app, so it could never
  log the app in. There is **no magic-link redirect handling**:
  `detectSessionInUrl` is off (see `supabase.ts`) so nothing races the code path,
  and the email template omits `{{ .ConfirmationURL }}` (Supabase then sends an
  OTP only, no link).
  ⚠️ Requires the Supabase email template to render `{{ .Token }}` (the 6-digit
  code) — without it, no code arrives. Splash + sign-in
  both use `pump-scene-empty.png` (dark dumbbell scene) + `letspump3-transparent.png`
  (brushy "Let's Pump!" wordmark) so the loading→form transition is seamless.
  The `Splash` plays a **guaranteed ~1.2s beat on every launch** (a `minBeatDone`
  timer): even when auth resolves instantly for a returning user, the splash is
  held then crossfades (AnimatePresence) over the already-mounted app/sign-in
  beneath it. Launch-only — AuthGate mounts once per load, not on internal nav.

### Cloud sync — Upstash Redis (RETIRED — static export cutover)
- `src/app/api/data/route.ts` — **removed**. Route handlers that read the
  request can't be statically exported, so the Upstash sync endpoint is gone.
- `src/lib/sync.ts` — now an **inert shim**: `sync()` is a no-op returning
  `'unconfigured'`; token getters/setters kept so `useCloudSync` compiles.
- `src/lib/sync-merge.ts` — KEPT (still used by `storage.importMergeData` for
  the EXPORT/IMPORT cross-device restore).
- `src/hooks/useCloudSync.ts` — unchanged shape; `dataVersion` now stays 0
  (sync is a no-op), so the dashboard refresh is driven by `bootRefresh` only.
  `CloudSyncCard` is hidden; component still in the tree for cleanup.

### View state + nav
- `src/app/page.tsx` — view state machine, plan state, tab-bar routing
  (`'workout' | 'history' | 'plan'`), in-file `PlanView` + `SessionDetailView`
  + `FeelAndNotesEditor` subcomponents. **Floating glass-pill back button**
  (sticky, fades in on scroll past 60px) lives here so the back action is
  always reachable — but is **suppressed on `gym`/`cardio`** views (those have
  their own sticky cockpit header, and the pill overlapped it + invited an
  accidental mid-workout exit). `SessionDetailView` embeds `FeelAndNotesEditor`
  so **feel + session notes stay editable on a finished session** (the only
  path to set them on one auto-finished via Back, which never sees the summary
  editor); both write through `patchSession`. `SessionDetailView` also renders
  logged intervals (`session.intervals`, any session type) as white cards with
  one row per block (`30s / 90s × 6`) and the total time, so an intervals-only
  plan session never reads as empty. Cardio entries render whenever the session
  has any, for any session type, so a gym session's logged finisher shows too.
  **Moment queue host:** `handleWorkoutComplete` receives the `moments` that
  `completeSession` returned (via `GymWorkout` / `CardioWorkout` `onComplete`)
  and shows them one at a time over the summary (`AnimatePresence
  mode="wait"`, so two moment screens never overlap). A moment's fire-once key
  is burned when it becomes the visible one; `handleCloseSummary` drops the
  rest.
  **PR flow:** `completedSessionPRs` state holds `{ prs, baselines }` received
  from `GymWorkout.onComplete`; passed to `SessionSummary`. The page-level
  `useWorkout` hook only drives `startSession` — its `newPRs` is always `[]`
  since no set logging happens in that instance.
- `src/app/layout.tsx` — root layout, font loading (Monoton + Pacifico +
  Outfit; **Space Mono retired** — `--font-mono` resolves to Outfit).

### Surfaces (components/workout/)
- `Dashboard.tsx` — home. Hero banner → plan chip + inline BP heart button
  → "Let's Go" CTA → 3 stat cards (warm-tint via `.surface-warm`, Records
  tile gets `.surface-warm--hot`) → Recent rows (via `sessionLabel`) →
  Latest PR dark-motif card (Pacifico + tabular weight + cyan horizon)
  followed by next-best PRs list. First-run empty state is a full-bleed
  `pump-scene-beach.png` scene card ("Ready when you are" / Pacifico "Log
  your first set") — taps through to start a workout. Once history exists that
  slot is recommissioned as `LastSessionCard` — a glanceable "Just finished /
  Last session" recap of the most recent workout (label + 3 key stats) atop
  the Recent list. **Intervals + zero stats:** Recent rows follow the History
  row pattern (exercise count only with exercises, miles only with cardio
  entries, plus "N intervals · m:ss"). `LastSessionCard` shows Time / Intervals
  / Interval time tiles for an intervals-only session, and adds an
  "N intervals · m:ss" caption under the usual tiles when intervals sit
  alongside lifting or cardio. **Backup row (EXPORT / IMPORT):** under the
  buttons, "N sessions on this device" shows `stats.storedSessions` (every
  session in the local store, content-free ones included, the same set EXPORT
  carries), so local can be checked against Supabase at a glance. It can be
  higher than the WORKOUTS tile, which counts only sessions with content.
  EXPORT downloads a file on web and copies to the clipboard on native; both
  report on the status line (success fades after 4s, errors stay until the
  next tap). Recent rows and the Last Session card skip content-free sessions
  (`getRecentSessions` filters on `hasLoggedData`).
- `GymWorkout.tsx` — most complex. Exercises, supersets, bodyweight, inline
  cardio, plan pre-fill. Opens `MomentScreen` with the PR descriptor when
  `newPRs` grows.
  **Plan pre-fill is strength-only:** only strength slots become exercise cards
  (with `plannedSets` / `plannedWeight` / `plannedReps`). In a mixed plan
  session the cardio / intervals slots appear in the inline CARDIO section,
  which starts open, as a read-only PROGRAMMED list (cardio shows
  `targetDurationMin`; intervals slots open `IntervalFlow` pre-filled from
  `intervalSpec`). Nothing auto-logs or auto-starts a timer.
  Module-level `displayWeight(lbs, unit)` / `parseInputWeight(val, unit)` helpers
  handle lbs ↔ kg conversion — storage is always lbs, display only converts.
  `weightUnit` state (`'lbs' | 'kg'`) is persisted to settings; toggled via
  `WorkoutTimerBar`'s pill. The `onComplete` callback carries
  `{ prs, baselines }` so `page.tsx` can pass real PR data to `SessionSummary`
  (the page-level `useWorkout` hook instance never sees set logs).
- `SessionPreview.tsx` — editable preview between plan-session tap and
  the workout surface. Routes on slot kind: strength rows show
  `sets · reps · weight` with the reps / weight editor; cardio and intervals
  rows show their prescription (`Cardio · 30 min`, `Intervals · 30s / 90s × 6`)
  with no editor, and the `~N MIN` estimate uses the prescribed time. "Let's Go"
  opens `CardioWorkout` when every slot is non-strength, otherwise `GymWorkout`
  (`page.handleStartFromPreview`), carrying `planSessionId` either way.
- `SessionSummary.tsx` — post-workout. "Synced to trainer" reassurance band,
  named feel rating (Brutal / Tough / OK / Good / Easy → `feel_score` +
  BRIEF), primary Pacifico "Done" CTA (honest — data's already in Supabase),
  secondary "Open with trainer" copies the brief. Logged intervals show as an
  "N intervals" hero-caption part, an INTERVALS / INTERVAL TIME stat pair, and an
  INTERVALS breakdown card (name, total time, round structure).
- `MomentScreen.tsx` (was `PRMomentScreen.tsx`): the V3 full-screen moment.
  Takes one `MomentDescriptor` (backdrop, optional wordmark + alt, Pacifico
  copy, headline, sub, sound path, dismiss label) with the original motion,
  6s auto-dismiss, tap-to-dismiss, and "Keep going". Entrance motion is gated
  on `prefers-reduced-motion` (fades only). The PR reward is one caller
  (`GymWorkout`: `pump-pr-burst.png` + `new-PR.png` + exercise name +
  "W × R" + "up from"), verified identical to the old screen by comparing
  rendered HTML; it passes no sound because `playPRFeedback` already fired.
  Milestone and planted moments are the other caller (the `page.tsx` queue).
- `src/lib/milestones.ts`: the moment engine. `MILESTONES` registry, trigger
  table order = queue order: `volume-one-million`, `sessions-75`,
  `streak-four-weeks`, `session-volume-35k`, `sessions-100`,
  `streak-six-weeks`. Predicates read one history pass (`summarizeHistory`):
  lifetime volume via `storage.sessionVolume` (the same formula as the
  dashboard's Lbs Moved), completed sessions of any type that have content
  (`storage.hasLoggedData`), best single session,
  and completed sessions with content per Monday-start local week (a streak is consecutive
  weeks with 4+ sessions, ending at the finished session's week).
  `evaluateFinishedSession` runs from `useWorkout.completeSession` right after
  `finalizePRs`, for gym AND cardio sessions, only on a fresh finish (an edit
  re-save of a completed session skips it). The Back auto-finish and
  `finalizeAbandonedSessions` never evaluate. The first evaluation runs a
  silent backfill against history minus the session just finished, marking
  already-satisfied milestones fired without showing them (sentinel written
  last, so an interrupted run repeats safely). Plan `moments` resolve
  `always`, `plan:activated`, and `session:<planSessionId>`; unknown triggers
  are ignored; planted moments queue after registry milestones with
  `/moment-rare.jpg` + `/moment-milestone.mp3` defaults. Fire-once keys are
  written only when a moment actually shows (`markMomentShown`, given the
  queued moment's full key). Registry milestones use `pump-moment-<id>`;
  planted moments use `pump-planted-moment-<rowVersion>-<id>`, so the two id
  spaces never collide and a planted id can be reused in a later plan version.
- `CardioWorkout.tsx` — multi-activity logger. Activity picker (run/bike/swim/
  row/elliptical/walk) stays; styling adopted Volume System tokens. Opens with
  `CardioSceneHeader` (cinematic cockpit, mockup §05) in place of the old inline
  countdown/stopwatch `Timer` card; owns the session-local renameable session
  name + computes the header's duration/distance totals.
  **Entries are editable after logging:** `CardioEntryCard` has a pencil beside
  the X that swaps the read-only stat row for inputs (duration as hours / min /
  sec, distance, incline for walk + run, speed for walk, notes) prefilled from
  the entry. Save sends only the changed keys through `updateCardioEntry`, so
  live-HR fields (`avgHr`, `maxHr`, `zoneSeconds`) survive an edit. Duration
  parsing and formatting (`toTotalSeconds`, `splitDuration`, `formatTime`,
  `calculatePace`, `parsePositiveFloat`) live at module scope, shared by the add
  form and the card. **Add form open state:** starts closed when the session
  already has cardio entries (open when it has none, seeded from storage since
  `useWorkout` loads after first render), and closes after a live HR session
  saves, matching the post-add state of a manual add. **Plan sessions:** when
  launched from an all-cardio / intervals plan session it receives
  `planSession` and shows a PROGRAMMED card (cardio slots with
  `targetDurationMin`, read-only; intervals slots open `IntervalFlow` pre-filled
  from `intervalSpec`), lists logged intervals, and enables Finish once an
  interval or cardio entry exists. The header name defaults to the plan session
  name. Free-form cardio is unchanged.
- `CardioSceneHeader.tsx` — the **cinematic cardio cockpit** (mockup §05): a
  full-bleed `pump-scene-cardio.png` neon-highway band with cyan
  "CARDIO · \<activity\>" caps, an inline-editable Pacifico session name (cardio
  has no persisted name field — derived default, renamed via the pencil, held in
  CardioWorkout state), and a giant Outfit-tabular hero timer at the vanishing
  point = **total logged duration**, flanked by live distance + pace. The cardio
  counterpart to `WorkoutTimerBar`; the logger is unchanged below it.
- `BottomTabBar.tsx` — persistent root nav. Hidden on workflow views (start,
  preview, gym, cardio, summary, session-detail).
- `BloodPressureSheet.tsx` + `src/lib/bp-sync.ts` — non-workout BP recorder.
  Dashboard heart button → bottom sheet (LOG / RECENT toggle, SYS/DIA/pulse,
  time, lisinopril toggle + how-long-ago buckets, notes, live AHA category).
  **Doctor export is scoped** — a `New · 7d · 30d · All` toggle drives both the
  RECENT list and the "Copy for doctor" text; default **New = only readings
  since the last copy** (a `pump-bp-last-shared` ISO cursor, advanced on each
  copy via `setBPLastShared`). Fixes the old "copy re-sends the whole list every
  time" — you now send only what's new.
- `PlanLoader.tsx` — parses trainer JSON (manual fallback to the Supabase
  plan fetch), shows plan details. Mounted inside the Plan tab view.
- `ReorderExercisesSheet.tsx` — dedicated reorder surface (framer `Reorder`).
  **Drag starts only from the grip handle** (`useDragControls` +
  `dragListener={false}` + `touchAction:none`) so the card body scrolls — that's
  what lets you reach below-the-fold exercises (whole-card drag used to eat the
  scroll). Working order is seeded **only on open** (depending on `exercises`
  re-seeded mid-drag and reorders "didn't take"). Commits via
  `useWorkout.reorderExercises`, which auto-unlinks supersets moved out of
  adjacency.
- `WorkoutHistory.tsx` — month-grouped list. Calm white cards, sentence-case
  via `sessionLabel`, demoted Delete affordance. Opens with a **beach-scene
  header banner** (repurposes `pump-scene-beach.png`, formerly only on the
  dashboard first-run state) with the filter-aware topline totals overlaid
  (Workouts · This Month · Lbs Moved, or Miles under the cardio filter) — this
  replaced the old 2-up surface-warm stat cards. Each row's right-side stats add
  "N intervals · m:ss" when intervals were logged, and cardio miles show only
  when the session has cardio entries; the exercise count shows only when the
  session has exercises. Content-free sessions (`storage.hasLoggedData` false)
  are hidden from the list, so they're also out of the banner totals and the
  month groups.
- `WorkoutTimerBar.tsx` — the **atmospheric cockpit header** (mockup §02):
  a cropped `pump-scene-gym.png` band carrying the session meta (cyan caps,
  e.g. "Push Day · 2 of 6 done"), the up-next exercise in Pacifico, the live
  elapsed clock, and the rest controls — quick presets or a live countdown
  that pulses (`glow-state--urgent`) in its final seconds. Sticky to the top
  of the scroll container. All timer logic is unchanged from the old light
  bar; only the presentation moved onto the scene. (Props: `metaLabel`,
  `exerciseName`, computed in GymWorkout.) Also hosts the **lbs / kg pill
  toggle** (`weightUnit` + `onToggleWeightUnit` props from GymWorkout).
- `Timer.tsx` — countdown + stopwatch. `RestTimerInline` exported for use
  inside GymWorkout.
- `IntervalFlow.tsx` — interval timer builder + runner.
  Optional `initialSpec` / `initialName` props pre-fill the builder with one
  Work / Rest block from a plan `intervalSpec`; absent falls back to the Custom
  default.
- `RetrowaveScene.tsx` — **retired/orphaned.** Was the old brand hero before
  `pump-header.png`. Kept on disk for now. Asset references (palms +
  reference HTML) live in `_archive/`.

### UI primitives
- `src/components/ui/sheet.tsx` — base Sheet. **Overlay Contract enforced
  here:** bottom/top sheets inline-style height to `90dvh` so consumers
  inherit a viewport-clamped sheet by default. Default close button is a
  44px+ touch target at top-right (`z-10` above content).

### Dev surfaces (behind auth gate; not linked from UI)
- `src/app/mockup/page.tsx` — visual gallery of every designed screen.
  Source of truth for design intent.
- `src/app/design/page.tsx` — Volume System token reference (typography,
  surfaces, glow-as-state, status colors).

## localStorage keys
- `dylan-workout-tracker` — all sessions, PRs, templates, settings
- `dylan-workout-plan` — active TrainerPlan JSON (separate key, replaced on
  plan update)
- `pump-plan-row-version` — Supabase `plans.version` integer at last fetch;
  used by `fetchActivePlan()` for freshness comparison (decoupled from the
  JSON blob's internal `"version"` field)
- `pump-prs-cache` — curated `prs` snapshot for instant first paint
- `pump-synced-sessions` / `pump-bp-synced` — ids already written to Supabase
  (sweep dedup)
- `pump-bp-readings` — blood-pressure readings (local store; synced to
  `bp_readings`)
- `pump-bp-last-shared` — ISO cursor for the BP doctor-export "new since last
  shared" default (advanced on each copy; local-only, never synced)
- `pump-moment-<id>`: fire-once key for a registry milestone (ISO timestamp,
  written when the moment is shown, or silently by the first-run backfill)
- `pump-planted-moment-<rowVersion>-<id>`: fire-once key for a plan-planted
  moment. Separate prefix so a planted id can never collide with a registry id;
  the plan row version makes the same id in a new plan version a new moment,
  while it still fires once within a version
- `pump-moments-initialized`: one-time silent backfill sentinel
- `pump-moments-plan-version`: plan version seen at the last Finish
  evaluation (`planId|version|rowVersion`); a change fires planted
  `plan:activated` moments
- `pump-sync-token` / `pump-sync-last` — Upstash bearer token + last-sync
  timestamp (DEAD — Upstash retired; keys read only by the inert sync shim)
- Supabase auth session — stored by `supabase-js` under its own `sb-*` key
  (one-time code login auto-restores)

## Env vars (Vercel project)
- **Supabase (Phase 1+):** `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` — inlined at build time (set in Vercel +
  **redeploy**).
  ⚠️ Setting these turns on the AuthGate hard-gate, so configure the
  **Supabase Auth → URL redirect allowlist** (localhost + pump.dylandibona.com)
  *first* to avoid lockout. Tighten the placeholder RLS to `auth.uid()` after
  first login.
  ⚠️ **Email templates (paste into the DD Health project — `eifcefpxttrijarsfjre`):**
  `signInWithOtp` picks the template by user state — **existing user → "Magic
  Link"**, **new/unconfirmed user → "Confirm signup"** — so paste the branded
  body into **BOTH** (Auth → Emails) and Save each, or you'll get the default
  (undesigned link) email on whichever path you hit. Both must include
  `{{ .Token }}` so the 6-digit code arrives — the PWA sign-in enters that code
  (`verifyOtp`). The default "Confirm signup" template has NO `{{ .Token }}`, so
  if your flow hits it untouched, no code is sent at all. The branded HTML body
  lives (version-controlled) at `supabase/email-templates/magic-link.html`; it
  renders **only** `{{ .Token }}` (code hero) and deliberately omits
  `{{ .ConfirmationURL }}` so Supabase sends an OTP only (no magic link).
  References the hosted `letspump-email.png` wordmark (an
  email-optimized 600px/82KB PNG — the app's full-res `letspump3-transparent.png`
  is left for `next/image` to optimize).
- **Upstash (RETIRED):** `SYNC_TOKEN`, `KV_REST_API_URL` / `KV_REST_API_TOKEN`
  (or `UPSTASH_REDIS_REST_*`) are no longer used — the `/api/data` route was
  removed for the static-export cutover. Safe to delete from Vercel.

## PUMP OS data flow
```
TRAINER (Claude Health Project / coach via MCP)
  → publishes active plan to Supabase `plans` (is_active = true)
  → PUMP fetchActivePlan() pulls it on load → saves to dylan-workout-plan
    (PlanLoader paste still works as a manual fallback)
  → maintains the curated `prs` table; PUMP's dashboard Records reads from it

User taps session → SessionPreview (plan sessions) → route on slot kind:
  all slots cardio / intervals → CardioWorkout (PROGRAMMED card, intervals
    pre-filled into IntervalFlow, planSessionId carried)
  any strength slot (every plan with no kind) → GymWorkout pre-fills strength
    slots; mixed sessions list cardio / intervals slots in the CARDIO section
  → logs actual sets (weight overrideable)
  → the instant a set sets a new best (newPRs grows): MomentScreen
    PR reward fires in-session (sound + burst + "up from")
  → completes session

On completion:
  → completeSession (Finish only, gym or cardio) runs finalizePRs, then
    milestones.evaluateFinishedSession; any unlocked moments play one at a
    time over the summary
  → SessionSummary generates BRIEF + captures named feel (Brutal/…/Easy)
  → session-sync sweep writes a row to Supabase `sessions`
     (raw_brief, feel_score, native GymExercise[], client_session_id UUID,
      payload jsonb = complete WorkoutSession for lossless coach reads)
  → idempotent — duplicate writes hit unique index, caught as 23505
  → BRIEF copied to clipboard via "Open with trainer" (secondary action)
```

## Active design decisions (current)

- **Volume System (v2)** — every component belongs to a volume.
  - **V3 (rare, earned, loud):** hero, primary CTAs, PR moment, workout-complete.
  - **V2 (ambient chrome):** titles, labels, tab bar, tags, card trim — loud but flat.
  - **V1 (the cockpit):** set rows, inputs, list rows — calm + neon-trimmed.
  - **Glow is a state, not a texture.** Resting cards do not glow.
  - Full doc: **`DESIGN.md`**.
- **Type system: one family with three registers + two display fonts.**
  Monoton (brand mark only), Pacifico (named moments), Outfit (everything
  else: caps tracked for chrome, sentence-case for body, `tabular-nums` for
  numbers). **Space Mono retired.** `font-mono` className auto-falls-through
  to Outfit via `--font-mono`.
- **Brand assets (2027 refresh, Dec 2026 generation set)** — every scene is a
  compressed JPEG from one prompt family (`DESIGN_REFRESH.md §E`); the raw
  picks live in `assets/12-19-26/`. Dashboard hero is now **layered**:
  `pump-scene-hero.jpg` (sunset band, Ken Burns) under
  `pump-wordmark-script.png` (brush-script PUMP on transparency) —
  `pump-header.png` (baked wordmark) survives only in the mockup gallery.
  Scenes: `pump-scene-gym/cardio/complete/empty/beach/history.jpg` (History
  has its own boardwalk band now instead of borrowing the beach). PR moment is
  `pump-pr-burst.jpg` + `new-PR.png`; the four milestone backdrops
  (`moment-volume/sessions/streak/rare.jpg`) were regenerated in the same
  family. App icon (iOS catalog + PWA 192/512 + apple-touch + favicon) is the
  chrome dumbbell on near-black. **`SceneImage`**
  (`src/components/ui/scene-image.tsx`) is the one way to render a scene:
  plain `<img>` cover fill with an optional `kenBurns` breath
  (`.scene-kenburns`, 22s transform-only cycle — retuned from 36s/1.07 after
  the breath proved imperceptible on device, disabled under
  reduced-motion); max one Ken Burns layer per screen (dashboard hero,
  History banner). Inventory in `DESIGN.md §7`.
- **Auth gate (Supabase)** — `AuthGate` hard-gates the whole app behind email
  login when `NEXT_PUBLIC_SUPABASE_*` are set; ungated/localStorage-only when
  unset. Single user. Health data, so RLS + an authed session are the only
  protection (publishable key is public).
- **Sign-in is a 6-digit code — code-only, no magic link.** Installed PWAs have a
  storage jar separate from Safari, so a tapped magic link logs in the *browser*
  not the app. Sign-in is two-phase (email → code): `signInWithOtp({ email,
  options: { shouldCreateUser: false } })` then `verifyOtp({ type: 'email' })`
  completes login inside the standalone app. No magic link is involved:
  `detectSessionInUrl` is off (`supabase.ts`) and the email template omits
  `{{ .ConfirmationURL }}` (OTP-only). `shouldCreateUser: false` blocks stray
  signups (single-user app). Needs `{{ .Token }}` in the Supabase email template
  (see Env vars).
- **Floating back-button pill** — sticky in the top-left, fades in on scroll
  past 60px. Reachable on drill-down views — but **suppressed on `gym`/`cardio`**
  (it overlapped the sticky cockpit header and risked an accidental mid-workout
  exit; those views keep the in-flow nav-bar Back).
- **Bottom tab bar** — Workout / History / Plan. Hidden on workflow views.
- **`sessionLabel` is the canonical display name** — prefer plan-session
  name (matched by `planSessionId`), fall back to capitalized type. Applied
  on Dashboard recent rows, History list, Session detail.
- **Records read from curated Supabase `prs` table.** Local PRs are kept
  only for in-session detection ("NEW BEST" badge).
- **Sessions finish reliably (Pass 1 / "4a" fix)** — leaving an active
  session via Back **auto-finishes** it when anything was logged; empty
  shells are discarded; a guarded sweep cleans pre-existing orphans on cold
  mount, on every transition into the dashboard view, and on PWA foreground
  return (visibilitychange) while on the dashboard. The sweep never runs while
  `activeSessionId` is set, so an active session can't be finalized.
  `completeSession` reads fresh from storage so it never silently no-ops.
- **Mid-workout reorder** — dedicated reorder sheet (not inline drag);
  **handle-only drag** (grip starts the drag; body scrolls, so below-the-fold
  exercises are reachable). Each exercise carries its own `sets[]` so logged
  data travels with the card. Moving a superset member out of adjacency
  auto-unlinks it (`dissolveBrokenSupersets`).
- **Set logging is race-safe** — `useWorkout.logSet` resolves
  fill-planned-slot-vs-append **inside the `mutate` transform** (against fresh
  `sessionRef` state), not from a stale render snapshot. This closed the
  double-tap clobber where two rapid logs grabbed the same planned index,
  dropped a set, and made a completed exercise persist as PARTIAL.
- **Session feel** — named 1–5 rating (Brutal / Tough / OK / Good / Easy);
  feeds `feel_score` (Supabase) + a `FEEL:` line in the BRIEF. Editable on the
  post-workout summary **and** on the session-detail view (via
  `FeelAndNotesEditor` → `patchSession`), so a session finished without it —
  e.g. auto-finished via Back — can still get feel + notes after the fact.
- **Cardio cinematic moment = a cockpit header, not a separate splash.** The
  mockup's §05 cinematic cardio screen ships as `CardioSceneHeader` atop the
  multi-activity logger (mirroring the gym cockpit, §02), not as a transient
  start-splash. Its hero timer is the **total logged duration** (the cardio
  banked), not a wall clock — honest for the post-hoc, entry-by-entry logging
  model. Session name is session-local + renameable (no persisted field, no
  Supabase/BRIEF churn). The logger (activity picker + entries) is unchanged.
- **"Synced to trainer" reassurance** — workout-complete shows a band:
  "Your trainer sees this in their dashboard. No paste needed." The primary
  CTA is "Done" (honest — the Supabase write already happened); secondary
  "Open with trainer" copies the BRIEF for explicit conversation.
- **Cloud sync is offline-first + Supabase** — localStorage stays the source of
  truth. Supabase is the cloud layer: auth + plan fetch + session push/pull + PR
  + BP, inert when env vars are unset. **Upstash is retired** (the static-export
  cutover dropped `/api/data`; `sync.ts` is an inert shim, `sync-merge.ts` kept
  only for the EXPORT/IMPORT restore). Sessions are bidirectional (push on
  finish, pull on load).
- **localStorage is per-container — now hydrated by a Supabase PULL.** A fresh
  container (native iOS app, installed PWA) starts with empty localStorage. As of
  the native cutover, `session-sync.pullRemoteSessions()` fetches the `sessions`
  table on load + dashboard return and merges it into local (prefer the lossless
  `payload`; reconstruct legacy shaped-only rows into gym sessions). Union-only by
  id + `client_session_id`; pulled ids are marked synced so the push sweep can't
  re-upload them. So sessions are now **bidirectional** (push on finish, pull on
  load) — `prs`/`plans` already pulled. The EXPORT / IMPORT buttons remain as a
  full-fidelity manual backup, but are no longer the only cross-device path.
- **Script-font nav titles on root views** — Plan, History, New Workout render
  their nav title in Pacifico (title-case). Workflow views keep Outfit 800
  uppercase.
- **Weight unit toggle (lbs / kg)** — storage is always lbs; `displayWeight` /
  `parseInputWeight` convert for display only. The active unit is stored in
  `settings.weightUnit` and toggled via the lbs|kg pill in `WorkoutTimerBar`.
  The add-set field converts its current value on toggle (not clears); inline
  set-edit uses local string state committed on blur (decimal points preserved).
- **PR logic: per-set Epley e1RM** — `e1RM = weight × (1 + min(reps,30)/30)`.
  Local detection only powers the in-session "NEW BEST" badge; the trainer
  curates the canonical PRs in the Supabase `prs` table.
- **Exercise names are canonicalized at every write site.**
  `normalizeExerciseName()` is applied to `addExercise`, `bulkAddExercises`,
  plan import, autocomplete commit, and `finalizePRs`. A one-time backfill
  on `getWorkoutData()` heals legacy malformed names on load.
- **Sound uses Web Audio API** — AudioContext + BufferSource so cues layer
  over music instead of claiming the iOS audio session. **The explosion is
  PR-only**; set-complete is its own 80s-synth asset (`/set-complete.mp3`) and
  timer-done is a synthesized tone — so logging a set no longer detonates.
- **Overlay Contract enforced at the `Sheet` primitive** — every bottom sheet
  inherits a viewport-clamped height (`90dvh`), pinned header/footer, single
  inner scroll region, and a ≥44px reachable close.
- **Milestone moments (Pass 3).** PR moments stay live mid-session.
  Milestones and plan-planted moments are evaluated once at Finish and play one
  at a time over the post-workout summary (a PR is always shown first because it
  already fired mid-session; then registry order; then planted). Leaving the
  summary drops the rest. Sessions finished via Back are never evaluated; a
  milestone they cross fires at the next Finish. A silent backfill on first run
  marks already-earned milestones without showing them.

## How to deploy
Push to `main` on GitHub. Vercel auto-deploys. No manual steps for code.
Env-var changes (Supabase keys) only take effect on a **fresh deploy** —
redeploy after editing them. **Supabase rollout ordering:** configure the Auth
redirect-URL allowlist *before* setting `NEXT_PUBLIC_SUPABASE_*` in Vercel, or
the AuthGate locks you out. The web build is a static export — Vercel serves
`out/`; `ios/` and `capacitor.config.ts` are ignored by the web build.

## Native app (Capacitor — iOS)
PUMP ships as both the Vercel PWA and a Capacitor native iOS app from the SAME
static export, so it can talk to the COROS heart-rate strap over Bluetooth
(impossible in an iOS PWA — no Web Bluetooth). The native app is the web app +
native plugins; no rewrite.
- `capacitor.config.ts` — `appId: com.dylandibona.pump`, `appName: PUMP`,
  `webDir: 'out'`. Capacitor 8 (8.7.1; uses Swift Package Manager for
  plugins, no CocoaPods).
- **UIScene lifecycle (REQUIRED — Dec 2026).** Xcode 27's SDK makes the
  scene-based lifecycle mandatory: without it, iOS 26+ devices kill the app
  the instant it launches, with a clean exit-0 and NO crash log (Simulator
  does not enforce it — builds 8/9 died this way on device while passing in
  the Simulator). The migration (per the Capacitor 8.5 update guide) lives
  in: `ios/App/App/SceneDelegate.swift` (creates the window +
  `CAPBridgeViewController` in code, forwards to `SceneDelegateProxy`),
  the `UIApplicationSceneManifest` block in `Info.plist`
  (`UIMainStoryboardFile` removed; never add `UISceneStoryboardFile` — it
  spawns a second web app), and `configurationForConnecting` in
  `AppDelegate.swift` (role-checked to `.windowApplication` so an external
  display mirrors instead of booting a second instance). Do not revert any
  of these pieces.
- `ios/` — the generated Xcode project (committed; build artifacts + the synced
  `App/App/public` web assets are gitignored via `ios/.gitignore`).
- **Dev workflow:** `npm run build` (→ `out/`) → `npx cap sync ios` (copies
  assets + plugins) → `npx cap open ios` (Xcode) → pick signing team → run on
  device/simulator. Distribution: paid Apple Developer → TestFlight.
- **Headless TestFlight ship (verified Dec 2026, no Xcode UI needed):**
  `npm run build` → `npx cap sync ios` → bump `CURRENT_PROJECT_VERSION` in
  `project.pbxproj` → `xcodebuild -project ios/App/App.xcodeproj -scheme App
  -configuration Release -destination 'generic/platform=iOS'
  -allowProvisioningUpdates archive -archivePath <path>` → `xcodebuild
  -exportArchive -archivePath <path> -exportOptionsPlist <plist with method
  app-store-connect + destination upload> -allowProvisioningUpdates`. The
  Xcode-managed signing session on this Mac authenticates the upload.
  ⚠️ Never trust a piped xcodebuild exit code (`| tail` masks failures):
  grep for `BUILD SUCCEEDED` / `ARCHIVE SUCCEEDED`, and verify the built
  product (scene manifest in Info.plist, new code in the binary/bundle)
  before installing or uploading. A stale .app in DerivedData installs
  silently after a failed build. If SPM compiles against a stale Capacitor
  after a version bump, delete the derivedDataPath and rebuild.
  TestFlight builds 8-10 are dead (8/9 pre-scene-migration, 10 had the
  imperceptible Ken Burns); build 11 is the first good 2027-refresh build.
- Supabase env (`NEXT_PUBLIC_SUPABASE_*`) is inlined at build time from
  `.env.local`, so the bundled app auth-gates + reads Supabase like the PWA.
- **Native init** — `src/components/native/CapacitorInit.tsx` (mounted in
  `layout.tsx`) runs native-only setup: `StatusBar.setOverlaysWebView(false)` so
  the header clears the status bar. No-op on web.
- **Heart rate (BLE)** — `@capacitor-community/bluetooth-le`.
  `src/hooks/useHeartRate.ts` connects the standard BLE Heart Rate Service
  (0x180D) / Measurement char (0x2A37) — the COROS strap broadcasts these, so no
  vendor SDK — and streams live BPM. `src/components/workout/LiveCardio.tsx` is
  the full live-session surface (mounted in `CardioWorkout`): connect → pick
  activity → Start (stopwatch + live BPM, accumulating avg/max) → Stop, which
  logs a `CardioEntry` with `avgHr`/`maxHr` (new fields on `CardioEntry`). Renders
  **nothing on web** (`supported = Capacitor.isNativePlatform()`); plugin is
  dynamically imported so it never enters the web bundle. Needs
  `NSBluetoothAlwaysUsageDescription` in `ios/App/App/Info.plist`. The manual
  cardio logger remains the fallback. HR shows on the entry card + in the BRIEF
  (so it reaches the coach), and rides along in the session `payload`.
  **HR accumulation is time-driven (Pass 2):** `useHeartRate` exposes `bpmRef`,
  written on every BLE notification. `LiveCardio` runs one 1-second tick while
  recording that credits the held bpm: a time-weighted `avgHr` (sum / ticks),
  `maxHr`, one second to its zone, and every 10th tick a `{ t, bpm }` sample
  into `CardioEntry.hrSamples` (the HR curve; live sessions only, not rendered
  yet). The old bpm-keyed effect weighted the mean by how often the value
  changed. The live readout still renders from `bpm` state. **Stop banks the
  entry immediately:** `onLog` writes it synchronously (activity, duration, HR
  fields) and returns the entry id. An optional refinement card then offers
  incline (walk + run) and distance; its button reads DONE when empty and ADD
  TO ENTRY otherwise, and sends only filled-in keys through `onRefine` →
  `updateCardioEntry`. Leaving, backgrounding, or an app kill only skips the
  refinement; the session is already saved. **A strap drop never strands a
  session:** while recording the panel stays up with Stop visible, shows
  "HR disconnected · reconnect", and the tick keeps counting time with no HR
  credit. The whole entry reaches Supabase inside `payload` with no sync change.
- **HR zones / time-in-zone** — `src/lib/hr-zones.ts` holds Dylan's
  trainer-defined zones (BPM bounds; single-user, edit there). `LiveCardio`
  shows the live zone chip and accumulates seconds-per-zone (one second per
  tick to the held bpm's zone) → `CardioEntry.zoneSeconds` (length-5 array).
  Rendered as a colored zone bar on the entry card; summarized in the BRIEF
  ("Time in zone: Z2 24:10 · …"). Manual entries have no zone breakdown.

## Keeping docs current (standing directive)
Docs are part of the change, not an afterthought. End every session with the
docs matching reality:
- Update **CLAUDE.md** in the same pass — architecture line, key files, active
  design decisions, localStorage keys, env vars.
- Tick/raise items in **BACKLOG.md**; keep **README.md**'s feature list +
  tech stack honest.
- Update **DESIGN.md** when a token, register, or volume rule changes.
- Update **MOCKUP_AUDIT.md** as items ship — it's the living punch list, not
  a one-time doc.
- Move shipped specs / superseded docs to **`_archive/`** with a one-line
  entry in `_archive/README.md`. Don't let stale docs sit in the root.

## Trainer side (not in this repo)
Coach behavior lives in the DD Health Claude Project instructions; all health
and training data lives in the DD Health Supabase database. Personal health
files never go in this repo (git history is permanent). Don't duplicate trainer
context here.

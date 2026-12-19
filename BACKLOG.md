# Product Backlog

---

## Completed

### Dec 19 2026 (review pass): dedicated design + code review of the refresh
- [x] **Design/interaction review (passed).** Gym cockpit scrim lightened to
  40/50/78 over the new deep-shadow scene (was a dark smudge); every scene now
  renders through `SceneImage` (CardioSceneHeader, SessionSummary,
  WorkoutTimerBar consolidated); MomentScreen got the brief's C5 backdrop
  entrance (1.12→1 scale, 1.2s, reduced-motion = fade) plus
  draggable/select guards; AuthGate splash breathing loop is now
  reduced-motion gated and the false "Prefer a link?" sign-in copy removed
  (the email is OTP-only by design). Hero wordmark kept at 58% (bold on
  purpose; 52-54% if more air wanted). Wordmark PNG resized 1100→720px
  (676KB→316KB, under budget).
- [x] **Code review (passed).** Dead `TONES.setComplete` synth recipe removed
  (unreachable once the sample mapped); stale comments fixed; CardioWorkout
  now preloads `workoutComplete` on mount (closes a flaky-network race where
  the Finish motif could fire late). Verified clean: no references to deleted
  assets anywhere (manifest, layout, iOS plist included), start/finish cues
  can't fire on edit paths, sweep can't race the Back auto-finish, no new
  lint/tsc findings.
- [x] **Sound-semantics fixes from review:** interval-flow completion no
  longer detonates the PR explosion — new `intervalComplete` cue, a 4-take
  metal-riff pool (the benched riffs found their home); cockpit rest-timer
  end now plays the soft synth `timerDone` instead of the set-banked chord.
- [ ] (deferred) SessionSummary PR-card legacy `animate-shimmer` is
  background-position-animated (paint-bound); swap for a transform sweep in
  the premium interaction pass.
- [ ] (deferred) GymWorkout set rows are keyed by index, so deleting a middle
  set exit-animates the last row (transient visual only; final state
  correct). Real fix needs stable per-set ids on `SetEntry`.

### Dec 19 2026 (later): Refresh asset integration (imagery + sound pass)
- [x] **New scene family wired in** (13 ChatGPT generations + round 2
  portraits, one prompt family, compressed to JPEG ≤ 320KB each). Scenes are
  now `.jpg`: gym/cardio cockpits, complete, sign-in/splash, first-run beach,
  PR burst, and a new dedicated History boardwalk band. All four milestone
  backdrops regenerated in-family (same filenames, no code change).
- [x] **Layered dashboard hero** — `pump-scene-hero.jpg` breathing (Ken Burns)
  under the new `pump-wordmark-script.png` overlay; `pump-header.png` retired
  from the live app (mockup gallery only).
- [x] **`SceneImage` component + `.scene-kenburns`** (22s transform-only,
  retuned from 36s/1.07 after on-device feedback; browser-QA verified moving
  breath, reduced-motion gated, max one layer per screen — dashboard hero and
  History banner have it today).
- [x] **App icon replaced everywhere** — chrome dumbbell on near-black: iOS
  asset catalog (build 8 will carry it), PWA 192/512, apple-touch, favicon.
- [x] **ElevenLabs sound pack wired** (`sounds.ts`): PR explosion
  (`/pr-explosion.mp3`, 2.2s chaotic detonation), set-complete tube-amp power
  chord, and two new session bookends — `workoutStart` (random 4-take pool:
  synthwave sting + three engine revs) and `workoutComplete` (victory motif).
  `SAMPLE_SOUNDS` supports pools with a random pick per fire. Bench takes
  (riffs, spare explosion) parked in `assets/12-19-26/sounds/`.

### Dec 19 2026: Refresh quick wins (motion pass 1 + sweep fix)
- [x] **Lingering IN PROGRESS session fixed** (`page.tsx`). The abandoned-session
  sweep now also runs on every transition INTO the dashboard view
  (prevViewRef-gated) and on visibilitychange→visible while sitting on the
  dashboard (the iOS PWA resume case that skipped the cold-mount sweep). Both
  triggers bail while `activeSessionId` is set, so an active session can never
  be finalized; the Back auto-finish clears the id synchronously before
  setView, so no race. Milestones still never evaluate on the sweep.
- [x] **Dead CTA shimmer revived** (`globals.css` `shimmer-sweep`,
  `Dashboard.tsx`, `CardioWorkout.tsx`). The "Let's Go" / cardio CTA shimmer
  was gated on `group-hover`, which never fires on iOS. Now a transform-only
  sweep, one pass per ~6s, peak alpha 0.3, killed under reduced motion.
- [x] **Sheet spring at the primitive** (`globals.css` targeting
  `[data-slot="sheet-content"][data-side="bottom"]`). Bottom sheets spring in
  with a soft overshoot (320ms, CSS `translate` keyframes). sheet.tsx itself
  untouched, so the Overlay Contract stands. Reduced motion: plain fade.
- [x] **Set rows enter/leave physically** (`GymWorkout.tsx`). AnimatePresence
  height+opacity collapse (~200ms, `initial={false}` so card mounts are
  quiet); replaced the old x-slide stagger entrance (stagger is banned in V1).
- [x] **Set-log confirm pulse** (`GymWorkout.tsx`). Single 250ms opacity/scale
  pulse on the just-logged row, detected by diffing isPlanned flags per
  render. Presentation only; logSet untouched.
- [x] **Rest-timer final-5s digit tick** (`WorkoutTimerBar.tsx`). Digits-only
  scale 1→1.06→1 per second while urgent, keyed remount re-runs the
  keyframes. Timer logic byte-identical.
- [x] **Tab select settle** (`BottomTabBar.tsx`). 200ms icon scale settle on
  selection; existing indicator springs unchanged.
- All new motion: transform/opacity only, ≤400ms, reduced-motion gated. Full
  refresh plan lives in `DESIGN_REFRESH.md`.

### Sep 14 2026: Empty sessions stop counting as workouts
- [x] **One definition of a workout.** `storage.hasLoggedData` (a logged set,
  a cardio entry, or a logged interval; planned placeholders don't count) now
  gates every workout count: `getWorkoutStats` totals, `getRecentSessions`
  (recent rows + Last Session card), the `WorkoutHistory` list, banner, and
  month groups, and `milestones.summarizeHistory` (session count and streak
  weeks). Local history held 20 content-free sessions: 15 import artifacts
  sharing a date with a real session, plus 5 standalone days whose data was
  never captured (Jun 25, Jul 13, Aug 22, Aug 30, Sep 5). On a fixture that
  mirrors it (67 stored, 20 content-free) WORKOUTS goes from 67 to 47. Volume is
  unchanged, and milestone fire-once keys and queued moments are identical
  before and after.
- [x] **Stored data untouched.** No deletion, migration, or sweep: the empty
  sessions stay in localStorage and Supabase. The backup row's "N sessions on
  this device" still counts every stored session (`storedSessions`), so it can
  read higher than WORKOUTS.
- [ ] **Known inaccuracy, deliberately not fixed: June 6 is stored twice** with
  identical content, which inflates Lbs Moved by about 21,600 lbs and counts
  one extra workout. Both copies have content, so `hasLoggedData` can't tell
  them apart. Catching it needs a content-similarity heuristic, and that risks
  hiding or deleting real back-to-back sessions. Left in place on purpose.

### Sep 14 2026: Set sound survives backgrounding (again)
- [x] **Root cause:** `playSound` only resumed a `suspended` AudioContext. After
  the app is backgrounded, iOS usually leaves it `interrupted` or `closed`, and a
  `resume()` from the visibility listener without a tap can be refused, so every
  later cue played into a dead context. Build 5's listener didn't cover this.
- [x] **Fix** (`sounds.ts`): every cue goes through `readyCtx()` inside the tap,
  which rebuilds a closed or stale context and resumes any non-running one. A
  `currentTime` probe on return to foreground catches a context that claims
  `running` with a frozen clock. Verified against a mock WebKit context across
  suspended / interrupted / closed / frozen: the old code went silent in three
  of the four, the new code plays in all four. **Not yet verified on a device.**

### Sep 14 2026: EXPORT works on the native app
- [x] **`<a download>` is inert in iOS WKWebView.** The dashboard EXPORT built a
  Blob and clicked a synthetic anchor with `download`; inside the Capacitor app
  that does nothing and reports nothing, so there was no way to get local data
  off the device. It works in a browser, which is why it went unnoticed. Do not
  rebuild a native file export on `<a download>`.
- [x] **Native EXPORT copies to the clipboard** (`Dashboard.handleExport`,
  gated on `Capacitor.isNativePlatform()`). Confirms "Copied N sessions to the
  clipboard."; says so plainly when the clipboard is missing or the write
  throws. Web keeps the file download and now also confirms on the status line
  ("Downloading N sessions as pump-backup-DATE.json"). No new dependencies (no
  `@capacitor/share` / `@capacitor/filesystem`).
- [x] **Local session count** shown under EXPORT / IMPORT, to compare against
  the Supabase `sessions` table. Local history and that table disagree; the size
  of the gap and its cause are both unverified. The native export exists partly
  so the local side can be pulled off the device and reconciled against the
  table to find out.

### Sep 14 2026: Pass 3 milestone moments
- [x] **MomentScreen** (`MomentScreen.tsx`, replaces `PRMomentScreen.tsx`). One
  descriptor-driven V3 screen for PRs, milestones, and planted moments. The PR
  moment is verified identical to before by comparing rendered HTML with and
  without "up from". Entrance motion fades only under `prefers-reduced-motion`.
- [x] **Milestone registry + engine** (`src/lib/milestones.ts`). The six
  trigger-table milestones in table order, computed from one history pass.
  Volume shares `storage.sessionVolume` with the dashboard's Lbs Moved; streaks
  use Monday-start local weeks.
- [x] **Silent first-run backfill.** Already-satisfied milestones are marked
  fired without showing, against history minus the session just finished; the
  sentinel is written last. Checked against the 56-session Supabase history:
  marks nothing and queues nothing, as the trigger table predicts.
- [x] **Evaluation at Finish for gym and cardio** (`useWorkout.completeSession`,
  after `finalizePRs`). Skipped for Back auto-finish, the abandoned-session
  sweep, and edit re-saves of completed sessions.
- [x] **Queue over the summary** (`page.tsx`). One moment at a time, PR first,
  then registry order, then planted; leaving the summary drops the rest.
  Fire-once keys burn when a moment shows.
- [x] **Planted moments** from the plan `moments` array: `always`,
  `plan:activated`, `session:<planSessionId>`; unknown triggers ignored.
- [x] **Moment sounds** as sampled entries in `sounds.ts`, plus
  `playSampleSound(path)`. PR explosion, `setComplete`, `timerDone`, and the
  visibility listener unchanged.
- [x] **History "0 exercises"** now omitted for a gym session with no exercises.

### Sep 14 2026: Pass 2 follow-up
- [x] **A finished live session is never lost** (`LiveCardio.tsx`, `CardioWorkout`
  `onLog`). Restores write-on-Stop: `onLog` persists the entry synchronously
  and returns its id. The incline / distance step is now a refinement of that
  saved entry (DONE when empty, ADD TO ENTRY otherwise), sending only filled-in
  keys through `onRefine`. Leaving or killing the app before it only skips the
  refinement. Verified with a throwaway script running `useWorkout`'s real
  storage path: the entry survives with all HR fields when refinement never
  runs, and a later refine leaves them untouched.
- [x] **Strap drop no longer strands a session** (`LiveCardio.tsx`). While
  recording, the panel and Stop stay up regardless of connection state, with a
  disconnected / reconnect line; time keeps counting with no HR credit.
- [x] **Logged intervals render outside the BRIEF** (session detail in
  `page.tsx`, `SessionSummary.tsx`, `WorkoutHistory.tsx`). Name, total time, and
  round structure, using each surface's existing card / row pattern.
- [x] **Gym inline cardio incline** now shows for walk and run, matching the
  cardio screen.
- [x] **Dashboard renders intervals** (`Dashboard.tsx`). Recent rows add
  "N intervals · m:ss" and drop zero stats (History row pattern);
  `LastSessionCard` shows interval tiles for an intervals-only session and an
  interval caption when they sit alongside lifting or cardio.
- [x] **Session detail shows cardio on gym sessions** (`page.tsx`). Cardio
  entries render whenever present, for any session type, like intervals.
- [x] **Milestone assets recorded for Pass 3** in `DESIGN.md` §7: four JPEG
  backdrops, two PNGs, two MP3s. The old `.png` backdrops are deleted. No code
  references them yet.

### Sep 14 2026: Pass 2 coaching blockers
- [x] **Item 4: HR time series + time-weighted avgHr** (`useHeartRate.ts`,
  `LiveCardio.tsx`, `types.ts`). The old `bpm`-keyed effect only ran when the
  value changed, so the mean was weighted by volatility and zone time was
  credited only at change boundaries. Replaced with one 1-second tick while
  recording that credits the held bpm (from a new `bpmRef`) to the sum, max, and
  zone, and pushes a `{ t, bpm }` sample every 10 seconds into
  `CardioEntry.hrSamples`. Captured only, not rendered. Reaches Supabase inside
  the session `payload` (the row writes the whole session object) with no sync
  change.
- [x] **Item 5: plan cardio / intervals sessions route to the right surface**
  (`page.tsx`, `SessionPreview.tsx`, `GymWorkout.tsx`, `CardioWorkout.tsx`,
  `IntervalFlow.tsx`, helpers in `utils.ts`). Routes on slot `kind` before
  reading sets. All-cardio / intervals sessions open `CardioWorkout` with a
  PROGRAMMED card; mixed sessions keep strength cards and list the rest in
  GymWorkout's CARDIO section; intervals slots pre-fill `IntervalFlow` from
  `intervalSpec`; cardio slots show `targetDurationMin`. Non-strength slots get
  no planned-set pre-fill. Preview shows each slot's prescription. The live v17
  plan sets no `kind` (checked in Supabase), so every session launches as before.
- [x] **Item 7: incline + distance on live cardio entries** (`LiveCardio.tsx`,
  plus the `onLog` handler in `CardioWorkout.tsx`). After Stop, one quick step
  with optional incline (walk and run) and distance, and a single Save.
  Corrections still go through the entry card's edit mode.

### Sep 14 2026: Plan schema step (additive, no behavior change)
- [x] **Widened the plan contract for Pass 2 / Pass 3** (`types.ts`,
  `plan-validation.ts` only). `PlanExercise` gains optional `kind`
  (strength / cardio / intervals, absent = strength), `targetDurationMin`, and
  a flat `intervalSpec`. `TrainerPlan` gains an optional `moments` registry
  with unknown keys preserved. The validator requires `sets` / `targetReps`
  for strength exactly as before, relaxes them for cardio and intervals (type
  still checked when present), and gives specific errors for an unknown
  `kind`, a malformed `intervalSpec`, and bad or duplicate moments. All fields
  inert until Pass 2 routes on them.
- [x] **v17 verified, not assumed.** A throwaway script ran the live active
  plan (row version 17, byte-checked against the database by md5) through the
  old and new validators: zero errors from both, normalized output strictly
  deep-equal. Script deleted afterwards.

### Sep 14 2026: Pass 1 stability (`.planning/pass-1-stability.md`)
- [x] **Cues go silent after backgrounding** (`sounds.ts`). A one-time
  `visibilitychange` listener recovers the AudioContext on return: a closed
  context is dropped (with its decoded buffers) so the next cue rebuilds it; a
  suspended or WebKit `interrupted` context is resumed, then a silent one-frame
  buffer reopens iOS output. No new dependencies.
- [x] **Completed exercises saved as PARTIAL** (`storage.ts`, `brief.ts`).
  Removed the load rule in `deriveExerciseStatus` that downgraded an exercise
  when average weight was under 70% of target. Status now tracks set completion
  only. The load signal moved into the BRIEF as `(avg X vs target Y)` on the
  exercise line when average working-set weight is outside 90-110% of target.
  **Forward-only by decision:** status is written once at finalize, so sessions
  finished before this change keep the PARTIAL the old rule gave them. No
  backfill, heal-on-load, or sweep. Old PARTIALs in History are expected.
- [x] **Cardio entries not editable after logging** (`CardioWorkout.tsx`).
  `CardioEntryCard` declared `onUpdate` but never used it. Added a pencil edit
  mode (duration, distance, incline, speed, notes) that saves only changed keys,
  so live HR data survives. Duration helpers lifted to module scope and shared
  with the add form.

### Jun 30 2026 session — TestFlight build 4 + plan label sync
- [x] **Native republish to TestFlight** — `npm run build` → `npx cap sync ios`
  → bumped `CURRENT_PROJECT_VERSION` 3 → 4 (both Debug/Release configs in
  `project.pbxproj`) → archived + distributed (TestFlight Internal Only). Build
  **1.0 (4)** carries the lbs/kg toggle + DB session pull, which were source-only
  before this (committed here — `WorkoutTimerBar.tsx` was uncommitted).
- [x] **Plan internal-version label synced** — active `plans` row (Reboot Block 2)
  had row `version = 5` but JSON `"version" = "4"`, so the app displayed "v4".
  Set `json.version = "5"` via `jsonb_set` so the displayed label matches the row
  version. (Cosmetic; freshness always keyed off the row version, never the blob.)

### Jun 27 2026 session — weight unit toggle + superset polish + ultra-review bugfix pass
- [x] **lbs / kg toggle** — `weightUnit` state in GymWorkout, pill in
  `WorkoutTimerBar` cockpit header. Storage stays in lbs; `displayWeight` /
  `parseInputWeight` convert for display. Add-set field converts on toggle (not
  clears); inline set-weight edit uses local string state on blur (decimal safe).
  Persisted to `settings.weightUnit`.
- [x] **Superset chain-link connector** — gradient-faded vertical lines + Link2
  chain icon + purple glow SUPERSET label + hover-reveal Unlink2 break affordance.
- [x] **Ultra-review bugfix pass (10 confirmed issues):**
  - `bp-sync`: `bpSweepInFlight` single-flight guard; 23505 dedup; `changed` flag
  - `plan-sync`: `pump-plan-row-version` key replaces fragile `__rowVersion` mutation
  - `storage`: module-level `_dataCache`; bodyweight PR infinite-write loop fixed
  - `session-sync`: `.limit(500)` on `pullRemoteSessions`
  - `GymWorkout → page`: dual-useWorkout fixed — PRs flow via `onComplete` callback
    into `completedSessionPRs` state; `SessionSummary` now actually receives earned PRs
  - `SessionDetailView`: weight label respects unit setting (was hardcoded "lbs")

### Jun 17 2026 session — bug fixes + BP export + coach payload + splash
- [x] **Six june12 bugs** (see `bugs-june12.md`): reorder handle-only drag +
  scroll, back-button suppressed on gym/cardio, `LastSessionCard` recap, feel/
  notes editable on finished sessions, explosion sound PR-only (set-complete =
  `/set-complete.mp3`), PARTIAL-status race fixed via race-safe `logSet`.
- [x] **Smart BP doctor export** — "new since last shared" cursor +
  `New · 7d · 30d · All` toggle.
- [x] **Lossless session `payload` jsonb** for the coach (DD Health migration +
  `buildRow`).
- [x] **Launch splash beat** — `AuthGate` holds the branded splash ~1.2s on
  every launch, then crossfades. Launch-only.
- [x] **Repurposed the wasted beach asset** — `pump-scene-beach.png` (formerly
  first-run only) now backs a History page header banner with the topline
  totals overlaid (replaced the 2-up stat cards).
- [x] **(bug) Lingering IN PROGRESS session** — FIXED Dec 19 2026 (see the
  Dec 19 entry above): guarded sweep on dashboard return + PWA foreground
  return.

### Jun 7 2026 session — Cardio cockpit + post-ship fixes
- [x] **Cardio cinematic cockpit** — `CardioSceneHeader` (mockup §05) atop the
  multi-activity logger.
- [x] **Dashboard load flashing** — was remounting on every boot data change
  (`key={dataVersion+bootRefresh}`); now a `refreshToken` prop re-derives data
  in place without replaying mount animations.
- [x] **Inline BP button off-screen** — decorative 600px halo overflowed the
  viewport → iOS sideways scroll. Fixed with `overflow-x: clip` (html/body) +
  `max-w-full` on the halo.
- [x] **PWA sign-in opened in browser** — magic link can't reach a standalone
  PWA's storage jar. Sign-in is now two-phase email → 6-digit code (`verifyOtp`)
  so login completes in-app; link kept as desktop fallback. _Needs `{{ .Token }}`
  in the Supabase Magic Link email template._
- [x] **Lint tidy (touched files)** — `AuthGate` ready-state now derived (no
  synchronous setState in effect); `page.tsx` scopes a single
  `react-hooks/set-state-in-effect` disable (legitimate external-store syncs in
  the view/boot controller); removed an unused import.
- [x] **Branded sign-in email** — `supabase/email-templates/magic-link.html`:
  dark neon template matching the sign-in screen, 6-digit code as the hero +
  "Let's Go" magic-link button (desktop fallback), responsive/fluid for phones.
  _Paste into Supabase Auth → Email Templates → Magic Link._

### Jun 6 2026 session — Design elevation (Pass 1–4) + tech fixes
- [x] **Volume System v2** — `DESIGN.md` ships as the design philosophy (three
  volumes / type registers / glow-as-state / Overlay Contract). v1 Miami Heat
  Wave moved to `_archive/DESIGN_SYSTEM_v1.md`.
- [x] **Foundation tokens** in `globals.css` — `.surface-warm`,
  `.surface-warm--hot`, `.text-body-quiet`, `.label-caps`, `.glow-state--*`,
  `.status-bp-*`.
- [x] **Space Mono retired** — `--font-mono` resolves to Outfit; existing
  `font-mono` className auto-cascades.
- [x] **Sheet primitive Overlay Contract** — viewport-clamped height +
  reachable 44px close enforced once at `src/components/ui/sheet.tsx`.
- [x] **`/design` dev route** — Volume System token reference.
- [x] **`/mockup` dev gallery** — every designed screen, source of truth for
  intent.
- [x] **Sign-in / splash** — `pump-scene-empty.png` + `letspump3-transparent.png` brushy
  logo + dark glass form.
- [x] **Floating glass-pill back button** — sticky, fades in past 60px scroll,
  always reachable mid-flow.
- [x] **Dashboard refresh** — stat cards on `.surface-warm`, Latest PR
  dark-motif card, plan chip + inline BP heart, calm Recent rows with
  `sessionLabel` (plan name).
- [x] **Workout complete** — "Synced to trainer" reassurance band, primary
  Pacifico "Done", secondary "Open with trainer", named feel rating
  (Brutal / Tough / OK / Good / Easy).
- [x] **PR full-screen reward** — `PRMomentScreen` component using
  `pump-pr-burst.png` backdrop + `new-PR.png` wordmark, triggered on
  in-session NEW BEST.
- [x] **BP sheet typography polish** + warm SYS/DIA card + Pacifico Save
  Reading.
- [x] **Cardio session token swap** — calmer stat numbers; activity picker
  preserved.
- [x] **History list refresh** — calm white cards, sentence-case via
  `sessionLabel`, demoted Delete affordance.
- [x] **Session detail refresh** — calmer header, white cards, `sessionLabel`.
- [x] **PlanLoader refresh** — sentence-case, calm cards, clean error block.
- [x] **MOCKUP_AUDIT.md** — living punch list, mockup vs. live.
- [x] **Exercise name normalization** (tech) — `normalizeExerciseName()`
  applied at 5 entry points + load-time backfill of legacy data.
- [x] **Records from curated `prs` table** (tech) — `prs-sync.ts` fetches
  Supabase, caches locally; dashboard reads from it; local PRs power only
  the in-session "NEW BEST" badge.
- [x] **Session-write idempotency** (tech) — `client_session_id` UUID minted
  on session start + single-flight sweep guard + `23505` unique-violation
  catch.
- [x] **Pacifico moment CTA universal** — Let's Go, Save Reading, Done, Open
  with trainer, Send magic link, Finish Workout.
- [x] **Pass 5 — closed the mockup-vs-live audit** (see `MOCKUP_AUDIT.md`):
  - Gym cockpit atmospheric header (`WorkoutTimerBar` rebuilt on
    `pump-scene-gym.png` + Pacifico up-next exercise + `glow-state--urgent`
    rest pulse + inline pink note panel); timer logic unchanged.
  - Workout-complete hero scene band (`pump-scene-complete.png`).
  - First-run empty state → `pump-scene-beach.png` scene card.
  - BP heart safe-area overflow fix.
  - `font-mono` className swept to `tabular-nums` across components.

### Jun 5 2026 session — Supabase cutover (Phase 1) + UI fixes
- [x] **Supabase auth** — magic-link sign-in gate (`AuthGate`), session persists to localStorage. App hard-gates when configured.
- [x] **Active-plan fetch** — pulls the coach's active plan from Supabase on load / Plan tab (`plan-sync.ts`); PlanLoader paste is now the fallback.
- [x] **Session write on finish** — reconciliation sweep writes finished sessions to Supabase `sessions` (`session-sync.ts`); dedup + offline retry; forward-only baseline.
- [x] **Session feel field** — 1–5 rating on the summary → `feel_score` + BRIEF.
- [x] **"In Progress" status bug (4a)** — root cause was Back-button abandonment; auto-finish-on-exit + cold-mount cleanup + hardened `completeSession`.
- [x] **Reorder exercises + edit supersets mid-workout (4b)** — dedicated reorder sheet (framer `Reorder`); superset members moved apart auto-unlink.
- [x] **Partial-set audit (4c)** — confirmed the local set-completion path persists through save + reload.
- [x] **Blood pressure recorder** — dashboard "Log BP" card + entry sheet (SYS/DIA/pulse, time, lisinopril toggle + how-long-ago buckets, notes, live AHA category). Local-first, swept to Supabase `bp_readings`.
- _Phase 2 done (Jun 22):_ Upstash retired via the static-export cutover (the
  `/api/data` route was dropped). Cutover spec archived to `_archive/`.

### May 21–22 2026 session
- [x] **Neon Pump wordmark** — replaced the Monoton/RetrowaveScene hero with the `pump-header.png` banner (full-bleed, flush to top); regenerated favicon + apple-touch + PWA icons from the new mark; brand kit saved as `public/pump-*.png`.
- [x] **Stale duplicate cleanup** — a 662 MB untracked `app/` copy was shadowing `src/app/` and breaking local build/dev (404s). Archived to `_Code Projects/_archive/`. All app code lives under `src/`.
- [x] **Cloud sync / multi-device** — offline-first sync to Upstash Redis. localStorage stays primary; full snapshot pushed to `/api/data`, server merges (union sessions, heavier PRs, LWW settings/plan) and returns the union. Bearer-token auth (`SYNC_TOKEN`). Survives a browser cache wipe; converges across devices.

### Apr 15 2026 session
- [x] **PR system rewrite** — per-set Epley e1RM, silent baselines for first-ever exercises, `previousE1rm` tracking, BRIEF annotation. Fixes the "90×15 frankenstein" bug.
- [x] **Session Preview screen** — plan sessions route through preview with editable target weight/reps before starting; freeform bypasses.
- [x] **Web Audio PR sound** — Spotify/podcasts no longer duck on set-complete or PR.
- [x] **Miami Heat Wave redesign** — light ice-tinted bg, hot-pink/cyan/purple accents, Monoton + Pacifico + Outfit + Space Mono typography, card glow system with spectrum-bar tops, 14px radius.
- [x] **Bottom tab bar** — Workout / History / Plan persistent root navigation with animated indicator.
- [x] **Dedicated Plan tab** — PlanLoader moved out of Dashboard into its own view.
- [x] **Retrowave dashboard hero** — full scene with Monoton PUMP mark, sun, palms, animated grid, scanlines.
- [x] **Script-font nav titles** — Plan / History / New Workout use Pacifico in the nav bar; in-page duplicate headings removed.

### Earlier
- [x] Core gym workout logging
- [x] Core cardio workout logging
- [x] PR tracking with celebrations (beats existing record only)
- [x] Exercise autocomplete with database
- [x] Rest timer (countdown) + stopwatch
- [x] Workout history with session detail
- [x] PWA manifest + icons
- [x] Sound + haptic feedback
- [x] **Bodyweight exercises** — BW toggle, 0-weight sets
- [x] **Mixed sessions** — cardio inline in gym view
- [x] **Supersets** — link exercises, visual grouping
- [x] **PUMP OS — Plan loading** — paste trainer JSON, sessions pre-fill
- [x] **PUMP OS — BRIEF generator** — Send to Trainer on session complete
- [x] **Autocomplete opens upward** — clears bottom bar
- [x] **Session summary stats fixed** — reads from storage, never shows 0

> _Design system note:_ The original "bold glass / neon / square-edge"
> dark theme was superseded in the April 15 2026 session by the
> Miami Heat Wave light theme from `april 15/DESIGN_SYSTEM.md`.

---

## High Priority

### Cross-device data sync (the real fix behind the "empty PWA" bug)
- [x] **Pull session history from the cloud on load** (shipped Jun 22, native
  cutover) — `session-sync.pullRemoteSessions()` fetches the `sessions` table on
  load + dashboard return and merges into local (prefer `payload`, reconstruct
  legacy shaped rows). Un-deprioritized because the native app starts with empty
  localStorage. Union-only by id + client_session_id; pulled ids marked synced.
  Sessions are now bidirectional. EXPORT/IMPORT remains as a manual backup.
- [x] **Lossless session `payload` for the coach** (shipped Jun 17) — added a
  nullable `payload jsonb` column on DD Health `sessions` (migration
  `add_sessions_payload_jsonb`) holding the COMPLETE `WorkoutSession`, written on
  push in `buildRow`. Coach now gets cardio + intervals + notes structurally, not
  just as prose in `raw_brief`. Additive — shaped columns untouched; legacy rows
  have null payload. Also the foundation if the cross-device pull is revived.

### Queued — scoped passes (deferred from Pass 5, by decision)
- [x] **Cardio cinematic splash** — shipped as `CardioSceneHeader`: a full-bleed
  `pump-scene-cardio.png` cockpit header atop the logger (mirroring how
  `WorkoutTimerBar` became the gym scene header). Cyan "CARDIO · \<activity\>"
  caps, inline-editable Pacifico session name, giant centered hero timer (total
  logged duration) flanked by live distance + pace. Replaced the old inline
  countdown/stopwatch `Timer` card; the multi-activity logger is untouched.

### Health (non-workout)
- [x] **Smart BP export** (shipped Jun 17) — "Copy for doctor" no longer dumps
  the whole list each time. Default **New = only readings since the last copy**
  (`pump-bp-last-shared` ISO cursor, advanced on copy), with a `New · 7d · 30d ·
  All` toggle driving both the RECENT list and the export. `BloodPressureSheet.tsx`
  + `getBPLastShared`/`setBPLastShared` in `storage.ts`.
- [ ] **BP reading edit/delete** — tap a past reading to correct or remove it (storage + sweep already support delete).
- [x] ~~BP history / trend view~~ — RETIRED (Jun 17). The RECENT list already
  shows past readings; a trend/average view is not wanted.

### PUMP OS
- [ ] Plan progress indicator — "Session 3 of 12" style tracking
- [ ] **"Up next" card on the home screen** — compute the next session by reading
  the most recent logged session's label and flipping Upper/Lower per the plan's
  weekly structure (e.g. last was Upper A → up next is Lower B). Client-side
  only, no schema change. Surfaces what the trainer infers so the rotation is
  obvious without asking. (`getNextPlanSession` in `storage.ts` already computes
  the next plan session by `planSessionId` rotation — mostly a matter of
  surfacing it on the dashboard. Supersedes the old "next session preview" line.)
- [ ] BRIEF share sheet — native iOS share instead of clipboard + open tab
- [ ] Superset auto-detection from plan (when `supersetWith` is set, auto-link on pre-fill)

### Core UX
- [x] **Clearer, breakable superset linkage (active workout)** (Jun 22) — linked
  cards now show a prominent centered SUPERSET pill (⚡ + connecting line) with a
  ✕ to break the bond in one tap (`unlinkSuperset`). Replaces the thin line +
  small text. `GymWorkout.tsx`.
- [ ] Swipe to delete sets
- [ ] Auto-start rest timer after logging a set (opt-in)
- [ ] Recently used exercises at top of search

---

## Medium Priority

### Cardio & heart rate (COROS HR monitor)
Goal: start a cardio session that tracks time + HR, finish with notes.
**Reality check — live HR in the iOS PWA is blocked:**
- **Web Bluetooth** (BLE Heart Rate Service `0x180D`) is the natural way to read
  a strap live, but Apple does **not** support it in Safari / iOS WKWebView — so
  the installed PWA can't talk to the COROS strap directly. (It *does* work in
  Chrome/Edge on Android/desktop — irrelevant to the iPhone use case.)
- **HealthKit** (COROS syncs HR there) is **native-only** — a PWA can't read it.
- ∴ "watch HR tick inside Pump during the run" needs a native wrapper; not doable
  in pure-PWA form.

Pragmatic paths, by effort:
- [x] **Manual avg/max HR fields on cardio entries** (shipped Jun 22). Type
  the numbers off the COROS watch at the end, with notes. Fits the post-hoc
  logging model. _Supersedes "Heart rate zone (manual)"._
- [ ] **#2 — Strava import (COROS → Strava → Pump)** (medium — planned next step
  for HR) — once the activity syncs to Strava, pull duration / distance / avg+max
  HR via the Strava API to pre-fill a cardio entry. Post-hoc, not live; needs
  Strava OAuth + an edge function. _Supersedes "Strava integration for cardio"._
- [x] **#3 — Native wrapper (Capacitor) for live BLE HR** (Jun 22) — shipped the
  Capacitor iOS app (static-export cutover) + `@capacitor-community/bluetooth-le`.
  `useHeartRate` connects the standard HR service (0x180D) and streams live BPM;
  `HeartRateConnect` (in CardioWorkout) is the connect button + live readout.
  COROS strap broadcasts standard BLE HR, so no vendor SDK.
- [x] **Live cardio session w/ HR recording** (Jun 22, Phase 4) — `LiveCardio`
  (in CardioWorkout): connect → Start (stopwatch + live BPM, accumulating
  avg/max) → Stop logs a `CardioEntry` with `avgHr`/`maxHr`. Shows on the entry
  card + BRIEF + rides in the session `payload` → reaches the coach. Manual
  logger remains the fallback.
  - [x] Manual avg/max HR fields on the cardio add form (Jun 22) — for sessions
    logged without the strap; shows on the entry card + BRIEF + payload.
  - [x] Time-in-zone (Jun 22) — Dylan's trainer zones in `hr-zones.ts`; LiveCardio
    accumulates seconds/zone → `CardioEntry.zoneSeconds`, shown as a zone bar +
    in the BRIEF + payload. Live zone chip during the session.
  - [x] Raw HR sample stream (Sep 14, Pass 2). Captured as a 10-second
    downsample in `CardioEntry.hrSamples` from the live tick loop; rides in the
    payload. Not rendered anywhere yet.
  - [ ] **HealthKit read** (still future) — a separate native capability if we
    later want Apple Health import; not needed for live BLE.

### Analytics & Dashboard
- [ ] Weekly volume chart (bar graph)
- [ ] PR progression timeline per exercise
- [ ] Streak tracking — consecutive training days/weeks
- [ ] Muscle group volume breakdown

### Timer
- [ ] Background timer with lock screen notification
- [ ] Per-exercise default rest time
- [ ] Auto-start rest timer after set

### Data
- [ ] Export session log as text (for pasting into Health Project history)
- [x] Full data export as JSON backup (dashboard EXPORT button)
- [x] Import from backup — dashboard IMPORT button; `importMergeData` unions a
  backup into local via `mergeEnvelopes` (safe, idempotent, full fidelity). This
  is the cross-device restore path (Safari → installed PWA).

---

## Low Priority

- [ ] **Fused superset block** _(parked — low priority, Jun 17)_ — one cockpit
  card with a single shared input toggling between the two paired exercises
  (mockup §02). Link/unlink already works; this is only an alternating-single-
  card logging UX, not a fix. Build only if the two-card view proves annoying.
- [ ] RPE per set
- [ ] Notes per set (not just per exercise)
- [ ] Failure indicator per set
- [ ] Tempo notation
- [ ] Calorie estimate for cardio
- [ ] Apple Watch companion (see "Cardio & heart rate" under Medium — native wrapper)
- _Heart rate / Apple Health / Strava → consolidated under_ **Cardio & heart rate (COROS HR monitor)** _in Medium Priority._

---

## Technical Debt

- [ ] **Codebase-wide lint debt** — the newer `react-hooks` rules
  (`set-state-in-effect`, `purity`) flag many pre-existing patterns across
  `useCloudSync`, `WorkoutTimerBar`, `useTimer`, etc. (~27 findings). The build
  does NOT gate on lint (Next 16), so it ships fine, but `npm run lint` is red.
  Sweep these deliberately in their own pass (mostly: derive initial state, or
  move `Date.now()`/`Math.random()` out of render). Don't bundle with feature work.
- [ ] Unit tests for useWorkout hook
- [ ] Virtualize long history lists
- [ ] Service worker for true offline (currently localStorage only)
- [ ] Error boundaries on workout views
- [ ] Loading skeletons

# Archive

Point-in-time documents kept for history. **Not current** — for the live state
see `../CLAUDE.md` (architecture + decisions), `../DESIGN.md` (Volume System),
`../MOCKUP_AUDIT.md` (living punch list), `../README.md`, and `../BACKLOG.md`.

| File / dir | What it was | Why archived |
|------|-------------|--------------|
| `DESIGN_SYSTEM_v1.md` | v1 of the design system, "Miami Heat Wave" (Apr 15 2026 design package). Vocabulary level — palette, fonts, card system. | Superseded by `../DESIGN.md` (Volume System v2), which adds the *grammar* (three volumes, glow-as-state, Overlay Contract). v1 vocabulary is still mostly intact — Outfit / Pacifico / Monoton, hot-pink + cyan + purple, 14px card radius — but Space Mono is retired and the loud-everywhere assumption is replaced. |
| `RETROWAVE_SCENE.html` | Reference HTML for the original animated retrowave dashboard hero. | Orphaned. The dashboard now renders `public/pump-header.png` directly. The `RetrowaveScene.tsx` component that ported this is still on disk but unmounted. |
| `palms/palm_*.svg` | Palm silhouette SVGs masked by the retrowave scene. | Orphaned with `RETROWAVE_SCENE.html`. |
| `april-15-README.md` | The April 15 design-package README — handover doc for the Miami Heat Wave brief. | Historical; everything in it shipped or moved into `../DESIGN.md` + `MOCKUP_AUDIT.md`. |
| `TECH_SPECS.md` | Early technical reference. | Superseded by `../CLAUDE.md`. Stale specifics: Brzycki PR (now Epley e1RM), Bebas Neue fonts (now Monoton / Pacifico / Outfit), `--radius: 0` square edges (now 14px), "no backend / no auth" (now Supabase + magic-link auth). |
| `NOTES_2026-04-15.md` | Session notes from the Apr 15 2026 work. | Historical — the PR rewrite + Miami Heat Wave redesign all shipped. |
| `PUMP_FIX_SPECS.md` | Root copy of the April 15 fix specs. | Explicitly superseded by `april-15-BUG_FIXES.md` (per the Apr 15 notes); all five fixes shipped. |
| `april-15-BUG_FIXES.md` | The April 15 design-package fix specs (moved out of the original `april 15/` folder). | Shipped. |
| `instructions.md` | The original one-paragraph project brief (Apr 6 2026). | Founding prompt; kept for provenance. The app long outgrew it. |
| `REVIEW.md` | Comprehensive code-review audit (Apr 20 2026, through commit `a5eb913`). | Point-in-time audit. Several findings since fixed (per-set Epley PRs, canonical `isWorkingSet`, `finalizePRs` commit point, `planSessionId` rotation, the mutator-race refactor). Remaining items predate the Supabase cutover — re-audit against current code before acting. |
| `UI-REVIEW.md` | Miami Heat Wave UI implementation audit (Apr 20 2026). | Point-in-time. The `.glass`→`.pump-card` migration it tracks is still partly open; current punch list lives in `../MOCKUP_AUDIT.md`. |
| `pump_build_spec_v2.md` | The Supabase cutover spec (Upstash → Supabase, Phase 1 + 2). | **Executed** (Jun 22 2026): Phase 1 (auth, plan fetch, session writes) and Phase 2 (Upstash retired via the static-export cutover) both shipped. Live state lives in `../CLAUDE.md`. |
| `FUNCTION_HEALTH_RESULTS.md` | Raw paste of a Function Health lab-results dashboard (Jun 5 2026). | Reference input for the coach's health profile. The coach now records labs in DD Health (Supabase), so this copy is a snapshot. **Deliberately gitignored (personal health data): lives on disk only. Do not add or commit it.** |
| `OLD-WORKOUTS-JUNE5.md` | PUMP BRIEF exports of the April to early June 2026 workouts, gathered Jun 5 2026. | Source for the June history import into Supabase; sessions now live in the `sessions` table. **Deliberately gitignored (personal training data): lives on disk only. Do not add or commit it.** |
| `trainer-project-instructions.md` | Was root `INSTRUCTIONS.md`: instructions for the Claude Health Project coach (DD Health is the source of truth; what to read at session start and write back). | Belongs to the coach setup (see `../trainer-os/`), not the app repo. Renamed so it can't overwrite `instructions.md` on a case-insensitive disk. |

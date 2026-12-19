# PUMP 2027 Refresh — Audit, Direction, and Build Plan

> Written Dec 19 2026 from a full design audit of the live codebase. This is the
> working brief for the 2027 refresh: imagery + motion, app icon, interaction
> animations, and the functionality tightening pass. Section E is the
> image-generation brief to take to ChatGPT.

## The end-feeling (the standard every choice is judged against)

"The lights just came on for me. This thing is alive: it breathes when it's
idle, it detonates when I earn it, and nothing about it ever gets between me
and the bar. My numbers are safe, my system is dialed, and the next session is
already waiting."

**Register:** product surface with brand-statement pockets. The Volume System
already encodes the split: V1 cockpit stays calm and untouchable; V3 moments,
scenes, splash, and icon are where the elevation and motion go.

---

## A. Look & feel audit (what's elevated, what's dated)

**Dashboard.** The Latest PR dark-motif card is the best V3-adjacent surface in
the app; warm-tint stat cards and LastSessionCard read calm and intentional.
The hero is the problem: `pump-header.png` is a static 1.35MB PNG with the
wordmark baked into the scene, so it can't breathe, parallax, or adapt. It is
the single biggest "2026 screenshot" tell. Also a real bug: the "Let's Go" CTA
shimmer is gated on `group-hover` (Dashboard.tsx:240, same on
CardioWorkout:516), and hover never fires on iOS, so the primary V3 CTA is
inert on the device it ships on.

**Gym cockpit (WorkoutTimerBar).** The scene-band concept and hierarchy are
right; the rest-pill urgency is correct glow-as-state. But
`pump-scene-gym.png` sits under a 62 to 88% navy scrim because the source
image has no quiet dark zone for text, so at band height it reads as a dark
smudge, not a place. The V1 set rows below are correctly sacred.

**Cardio (CardioSceneHeader).** Best scene surface in the app. Miss: the hero
timer is total banked duration, so between entries the screen is literally
frozen. One slow ambient treatment here pays the "it breathes" line directly.

**Moments (MomentScreen).** The choreography is good (staged springs,
reduced-motion fades, 6s auto-dismiss). The assets are not: all four milestone
backdrops are landscape ~1200px images object-covered into a full-screen
portrait viewport at 3x, so they're both cropped (~60% discarded) and soft.
The rarest, loudest screen in the app is its blurriest. Highest-priority
replacement. `pump-pr-burst.png` is correctly portrait but 2.8MB and short of
a 9:19.5 fill.

**Summary.** Honest and warm; flat only in that the band is static and shares
the heavy-scrim problem.

**Sign-in / splash.** Already the most alive screen (breathing wordmark,
seamless crossfade). The backdrop is 3:4 forced into 9:19.5 and slightly
under-res at 3x; replace at phone resolution, keep the composition.

**History / first-run.** `pump-scene-beach.png` is landscape, and the
dashboard first-run card force-crops it to portrait 3:4, discarding ~75% of
the image. The empty state deserves its own portrait asset.

**Cross-cutting.** Scene PNGs run 1.3 to 2.8MB served raw by the static
export; every refreshed scene should land as JPEG/WebP at or under ~400KB.
`useReducedMotion` only gates MomentScreen today; every new ambient loop must
be gated.

---

## B. Vibe: where it is, where it goes

Today: light-theme Miami synthwave, 2026 vintage. The grammar (tokens, Volume
System, type) is dialed and coherent. The imagery is the weak layer: seven
stylistically inconsistent AI generations, landscape assets jammed into
portrait holes, wordmarks fused into scenes.

**Chosen direction: "After Dark" cinematic synthwave, with the chrome-dumbbell
motif borrowed for the icon and moment backdrops.**

- Changes: regenerate every scene as one photographic-cinematic family. Dusk
  and night, volumetric neon as light sources (not stickers), film grain,
  anamorphic flare, deep `#0A0020` shadows that double as text zones so scrims
  can drop from ~88% to ~40%. Wordmark layers separated from scene layers so
  imagery can move independently.
- Stays: palette, tokens, fonts, light-theme V1 cockpit, every layout.
- Risk: low. Pure asset + light motion work; zero component structure changes.

Rejected: a dark-first or amber palette pivot. The light V1 cockpit is
load-bearing ("loud chrome, calm canvas"); darkening the canvas destroys the
contrast mechanism that makes V3 land.

---

## C. Motion plan (transform/opacity only, ranked)

Existing vocabulary to build on: framer-motion in ~20 components, entry
fades + `whileTap`, `AnimatePresence` (splash crossfade, moment queue),
`useReducedMotion` in MomentScreen, CSS keyframes (`pulse-hot`, `shimmer`,
`float`, `countUp`), the splash wordmark breathing loop.

**Quick fix**
1. Revive the dead CTA shimmer: swap `group-hover` for a slow always-on sweep
   (one pass every ~6s, opacity ≤ .5), reduced-motion gated. Near-zero effort.

**Ambient / idle (scenes)**
2. One shared `<SceneImage>` component: Ken Burns `scale 1 → 1.07` over
   25 to 35s, `repeatType: 'mirror'`, linear, `useReducedMotion` gate. Applied
   to all six scene surfaces. Needs ~8% bleed in the new images.
3. Dashboard hero parallax once the wordmark is a separate layer
   (`useScroll`/`useTransform`, y at -0.15x scroll).
4. Cardio vanishing-point drift: ±4px y, 8s mirror, so the frozen banked timer
   sits on a road that still goes somewhere.

**Earned (V3)**
5. MomentScreen backdrop entrance: `scale 1.12 → 1` over 1.2s, then hand off
   to the slow loop. Reduced motion: fade only, as today.
6. PR headline count-up ("185 × 8") via `useMotionValue`, 0.6s; tabular-nums
   means no layout shift.
7. One light sweep across `new-PR.png` on entrance (masked gradient, single
   pass). Additive to the existing spring choreography.

**Micro-interactions (V1, restraint mandatory)**
8. Set-log confirm: single 250ms opacity/scale pulse on the logged row. No
   glow; a logged set is a past state.
9. Rest timer final-5s: per-second `scale 1 → 1.06 → 1` tick on the digits
   only.

**WKWebView jank flags**
- `pulse-hot` / `glow-state` animate box-shadow (paint-bound): fine at pill
  size, never on full-width cards or scene bands. New ambient glow = a
  pre-blurred layer animated with opacity.
- Never animate `filter: blur()` or backdrop-filter. Max one Ken Burns layer
  plus one small loop per screen.
- Cap full-screen sources at ~1290×2796 and compress hard (3x + scale
  transform allocates big GPU textures).
- Keep the sticky cockpit scene motionless (or slowest rate) while a rest
  countdown is live: sticky layer + 1Hz re-render + animation is the one
  plausible jank stack.

---

## D. Interaction animation track (React components)

Goal: elegantly simple, physical, invisible-until-felt. emil-design-eng rules
apply: motion only where it communicates, transform/opacity only, nothing that
calls attention to itself inside V1.

Candidates, ranked (each independently shippable):
1. **Sheet open/close** (`sheet.tsx`): spring-in from bottom with a soft
   overshoot (stiffness ~300, damping ~30), overlay fade. One change at the
   primitive elevates every sheet (BP, reorder, timer).
2. **Tab bar switch** (`BottomTabBar.tsx`): the active indicator already
   animates; add a subtle icon scale-settle (1 → 1.15 → 1, 200ms) on select.
3. **Set row add/remove**: `AnimatePresence` height+opacity collapse so rows
   enter and leave physically instead of popping.
4. **Button press depth**: standardize `whileTap={{ scale: 0.97 }}` on all
   primary CTAs (several already have it; make it a shared prop or component).
5. **Rest-timer start**: the pill morphs from preset chips to countdown with a
   layout animation (`layout` prop) instead of a swap.
6. **Stat count-up on summary**: numbers roll up once on mount (0.6s), then
   never again. Earned context only.
7. **Feel-rating select**: the chosen chip gets the hot gradient with a 150ms
   scale-settle; neighbors dim 10%.
8. **Moment dismiss**: swipe-down to dismiss with velocity-aware exit, in
   addition to tap.

Where to stop: no stagger choreography on lists in V1, no parallax inside
sheets, no springs on inputs, nothing above 400ms outside V3.

**Component sourcing: 21st.dev.** The 21st skill is installed
(`npx @21st-dev/cli login` to authenticate; the global `21st` binary needs
npm's bin dir on PATH, but npx works without it). Use it two ways:
- `find` / `show` for reference patterns when building D1 to D8 (sheet
  springs, tab indicators, animated number counters, swipe-dismiss), picking
  motion patterns rather than wholesale components: PUMP's look stays
  token-driven, so adopted components get reskinned onto the Volume System
  tokens, never dropped in with their own palette.
- `check` as a UI review pass after each design-track PR.

---

## E. Image-generation brief (take this to ChatGPT)

Global style block, appended to every prompt:

> "Cinematic synthwave, Miami 1987, a fever dream of urban aspiration and
> health, cool and slightly over the top, photographic realism with retrowave
> color grading. Hot pink #FF0080 and cyan #00FFEE as volumetric light sources, deep
> navy #0A0020 shadows, subtle film grain, anamorphic lens flare. No text, no
> words, no watermark, no logo."

Deliver each at highest quality; final files compressed to JPEG/WebP ≤ 400KB
(full-screen moments ≤ 600KB). Every full-screen asset goes portrait at device
resolution; every band asset stays ~3:1 with ~8% bleed for Ken Burns; nothing
lands as PNG unless it needs alpha.

| # | Asset (replaces) | Used in | Size / AR | Composition + quiet zones | Motion |
|---|---|---|---|---|---|
| 1 | `pump-scene-hero.jpg` (pump-header.png) | Dashboard hero | 2600×870, ~3:1. NO baked wordmark (renders as separate layer) | Retrowave sunset horizon, sun arc center, palms flanking. Center third tonally even for the wordmark overlay | Ken Burns + scroll parallax; 8% bleed |
| 2 | `pump-scene-gym.jpg` | Gym cockpit band | 2600×870, 3:1, bleed | Dark neon gym interior, light sources low. CRITICAL: upper-left two-thirds deep shadow (text zone: caps + Pacifico + clocks) so the scrim can drop to ~40% | Ken Burns (slowest while resting) |
| 3 | `pump-scene-cardio.jpg` | Cardio header | 1920×1080, 16:9, bleed | Neon highway, vanishing point DEAD CENTER; center third dark and even (giant timer). Top-left quiet for eyebrow + name | Ken Burns + y-drift |
| 4 | `pump-scene-complete.jpg` | Summary hero band | 1920×1080, 16:9, bleed | Sunset rooftop after the work, amber-into-pink. Left half darker (caps + Pacifico overlay) | Ken Burns |
| 5 | `pump-scene-empty.jpg` | Sign-in + splash, full screen | 1290×2796, 9:19.5 portrait | Chrome dumbbell floating over night-sky sunset, palms flanking. Dumbbell upper 40% (wordmark overlays middle), bottom third very dark (form) | Slow zoom behind the breathing wordmark |
| 6 | `pump-scene-firstrun.jpg` (new; beach is force-cropped today) | Dashboard first-run card | 1536×2048, 3:4 portrait | Calm dawn beach, horizon upper third. Bottom quarter dark (caps + Pacifico "Log your first set") | Light Ken Burns |
| 7 | `pump-scene-history.jpg` (optional) | History banner | 2600×870, 3:1, bleed | Calm dusk boardwalk variant. Center-left quiet for totals overlay | Ken Burns |
| 8 | `pump-pr-burst.jpg` | PR MomentScreen | 1290×2796 portrait | Radial neon starburst from center; center 50% darker (wordmark + "185 × 8" + captions) | Entrance scale 1.12→1 then slow loop; bleed |
| 9–12 | `moment-volume / -sessions / -streak / -rare .jpg` (all currently landscape, cropped + soft) | Milestone MomentScreens | 1290×2796 portrait EACH | Four distinct scenes, one family: volume = mountain of iron plates under neon; sessions = gym at night, 100 lights; streak = road at speed; rare = cosmic aurora chrome. All: center 50% dark for copy | Same as #8 |
| 13 | App icon master | iOS appiconset + PWA | 1024×1024, opaque, no alpha, flat square | Chrome dumbbell centered, ~10% margin, pink rim light left / cyan right, near-black #0A0020 field. Must read at 29px: one object, no scene detail | None |
| 14 | KEEP: `letspump3-transparent.png`, `new-PR.png` | Wordmarks | as-is | Survive the refresh | Already animated |

---

## F. App icon

Current: wordmark icon. PWA `pump-icon-192/512.png` + `apple-touch-icon.png`
(180); native is a single 1024×1024 opaque master in
`ios/App/App/Assets.xcassets/AppIcon.appiconset/` (Xcode derives all sizes).
An unused `pump-icon-neon.png` (1254², the saved neon dumbbell) already sits
in `public/` as the sketch.

**Recommended: the chrome dumbbell** (spec row #13). A brand object reads at
29px where a script wordmark cannot, and it ties the icon to the splash seen
immediately after tapping it. Alternatives considered: neon-tube "P" glyph
(keeps type identity, riskier to make non-generic), abstract horizon mark
(most mature, least literal).

Pipeline: 1024 master replaces `AppIcon-512@2x.png`, then `npx cap sync ios`;
downscale to 512/192 (manifest) and 180 (apple-touch). iOS 18 dark/tinted
variants optional later.

---

## G. Functionality tightening track (parallel, from BACKLOG)

1. **Abandoned-session sweep on dashboard return** (open bug): sweep runs only
   on cold mount; iOS PWA resume skips it. Guarded sweep on dashboard return.
2. **"Up next" card on the dashboard**: `getNextPlanSession` already exists in
   storage; surface it. Pairs with a plan progress line ("Session 3 of 12").
3. **Verify the audio-backgrounding fix on a real device** (TestFlight
   build 8 moment).
4. **Reconcile local vs Supabase session counts** using the native EXPORT.
5. **BP reading edit/delete** (storage + sweep already support delete).
6. **Lint debt sweep** (~27 react-hooks findings) as its own pass.

---

## H. Guardrails (must not change)

1. Workout mechanics untouched: `storage.ts`, `useWorkout`/`logSet`
   race-safety, finalization, PR commit, all sync modules, BRIEF, moment
   queue/fire-once logic.
2. V1 cockpit calm is sacred: set rows, inputs, lists get at most C8 to C9 and
   D3 to D4. No ambient motion, no resting glow below the cockpit header.
3. "Glow is a state, not a texture" survives. New atmosphere lives in imagery,
   never in new always-on box-shadows.
4. Overlay Contract (`sheet.tsx`): 90dvh clamp, pinned header/footer, ≥44px
   close. No scene treatment inside sheets.
5. `prefers-reduced-motion` gates every new loop and the entrance zoom.
6. Timer logic and the Back/auto-finish flow stay byte-identical.
7. Static-export constraints: assets served raw from `public/`, scenes ≤
   ~400KB, no new API routes, must keep working in Capacitor WKWebView.
8. Type system locked: Monoton brand-only, Pacifico moments, Outfit the rest.
9. Doc sweep on ship: DESIGN.md §6–7, MOCKUP_AUDIT.md, CLAUDE.md updated in
   the same pass.

---

## Suggested sequence

1. **Images first** (you, in ChatGPT, from section E). Everything else keys
   off the new asset family.
2. **Quick fixes now, no assets needed**: dead CTA shimmer (C1), sheet spring
   (D1), set-row AnimatePresence (D3), abandoned-session sweep (G1).
3. **`<SceneImage>` component + Ken Burns** lands with the first new scenes.
4. **Icon** (spec #13) + TestFlight build 8, verifying audio on device (G3).
5. **Moment backdrops** (#8 to #12) + earned-motion upgrades (C5 to C7).
6. **Up-next card + plan progress** (G2), then the rest of G.
7. Doc sweep (H9).

'use client';

/* eslint-disable react-hooks/set-state-in-effect --
   This is the app's view/boot controller. Several effects intentionally sync
   from non-reactive external stores (localStorage via getPlan/finalize…, Supabase
   via syncActivePlan) into React state in response to a signal (mount, view
   change, sync dataVersion). That's a legitimate effect use, not the
   derived-state anti-pattern the rule targets. Scoped to this rule only. */

import { useState, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, Timer as TimerIcon, Dumbbell, Activity, Pencil, Send, Check } from 'lucide-react';
import { Dashboard } from '@/components/workout/Dashboard';
import { SessionStart } from '@/components/workout/SessionStart';
import { GymWorkout } from '@/components/workout/GymWorkout';
import { CardioWorkout } from '@/components/workout/CardioWorkout';
import { SessionPreview } from '@/components/workout/SessionPreview';
import { SessionSummary } from '@/components/workout/SessionSummary';
import { MomentScreen } from '@/components/workout/MomentScreen';
import { WorkoutHistory } from '@/components/workout/WorkoutHistory';
import { BottomTabBar, TabKey } from '@/components/workout/BottomTabBar';
import { Timer } from '@/components/workout/Timer';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { WorkoutSession, WorkoutType, TrainerPlan, PlanSession } from '@/lib/types';
import { useWorkout } from '@/hooks/useWorkout';
import { useCloudSync } from '@/hooks/useCloudSync';
import { getSession, getPlan, getNextPlanSession, hasLoggedData, finishOrDiscardSession, finalizeAbandonedSessions, patchSession, getSettings } from '@/lib/storage';
import { generateBrief } from '@/lib/brief';
import { fetchActivePlan } from '@/lib/plan-sync';
import { pushUnsyncedSessions, pullRemoteSessions } from '@/lib/session-sync';
import { pushUnsyncedBP } from '@/lib/bp-sync';
import { markMomentShown, type QueuedMoment } from '@/lib/milestones';
import { preloadSound, playWorkoutStartFeedback, playWorkoutCompleteFeedback } from '@/lib/sounds';
import { parseSessionDate, sessionLabel, isNonStrengthSession } from '@/lib/utils';
import { PlanLoader } from '@/components/workout/PlanLoader';

type View = 'dashboard' | 'start' | 'preview' | 'gym' | 'cardio' | 'summary' | 'history' | 'plan' | 'session-detail';

function fmtWeight(lbs: number): string {
  const unit = getSettings().weightUnit;
  if (unit === 'kg') return `${Math.round(lbs * 0.453592 * 10) / 10} kg`;
  return `${Math.round(lbs)} lbs`;
}

// Named feel rating — same scale as the post-workout SessionSummary. Surfaced
// on the session-detail view so feel + notes stay editable AFTER a session is
// finished (a session auto-finished via Back never sees the summary editor).
const FEEL_OPTIONS: { n: number; label: string }[] = [
  { n: 1, label: 'Brutal' },
  { n: 2, label: 'Tough' },
  { n: 3, label: 'OK' },
  { n: 4, label: 'Good' },
  { n: 5, label: 'Easy' },
];

// Views that are "root tabs" — the tab bar highlights one of them and is shown.
// Other views (start, preview, gym, cardio, summary, session-detail) are
// workflow/drill-down screens where the tab bar is hidden.
function activeTab(view: View): TabKey | null {
  if (view === 'dashboard' || view === 'start') return 'workout';
  if (view === 'history') return 'history';
  if (view === 'plan') return 'plan';
  return null;
}

export default function Home() {
  const [view, setView] = useState<View>('dashboard');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [viewingSession, setViewingSession] = useState<WorkoutSession | null>(null);
  const [showTimer, setShowTimer] = useState(false);
  const [plan, setPlan] = useState<TrainerPlan | null>(() => getPlan());
  const [activePlanSession, setActivePlanSession] = useState<PlanSession | null>(null);
  const [showSessionBrief, setShowSessionBrief] = useState(false);
  const [sessionBriefText, setSessionBriefText] = useState('');
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const [pendingPreview, setPendingPreview] = useState<{ planSession: PlanSession; date: string } | null>(null);
  // Milestone / planted moments unlocked by the session just finished with
  // Finish. Shown one at a time over the summary; cleared when it closes.
  const [momentQueue, setMomentQueue] = useState<QueuedMoment[]>([]);
  // Bumped after a cold-start cleanup so the dashboard remounts and reflects
  // any orphaned in-progress sessions that were just finalized.
  const [bootRefresh, setBootRefresh] = useState(0);

  // PRs/baselines earned during a completed workout. Populated from GymWorkout
  // via the onComplete callback (the hook instance inside GymWorkout is the one
  // that actually sees set logs — the page-level hook never does, so newPRs
  // from that hook is always []).
  const [completedSessionPRs, setCompletedSessionPRs] = useState<{ prs: string[]; baselines: string[] }>({ prs: [], baselines: [] });

  // True once the user has scrolled past the inline nav bar — drives a
  // floating glass-pill back button so the back action is always reachable
  // without resorting to the browser back button.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const { session, startSession } = useWorkout({
    sessionId: activeSessionId || undefined,
  });

  // App-wide cloud sync (offline-first; no-op until a token is connected).
  const cloudSync = useCloudSync();

  // A sync that pulled in remote changes may have replaced the stored plan;
  // refresh the React copy so the dashboard reflects it.
  useEffect(() => {
    setPlan(getPlan());
  }, [cloudSync.dataVersion]);

  // Abandoned-session sweep. Finalize in-progress sessions with logged data
  // (so they show in history with a real status instead of a permanent "In
  // Progress" row) and drop empty shells. Runs on cold mount (view starts
  // 'dashboard', so the first transition check passes) AND on every return to
  // the dashboard view — an installed iOS PWA resuming from background often
  // skips the remount, so a mount-only sweep could miss a lingering session.
  // Guard: never runs while a session is active (activeSessionId set). That
  // can't race the Back auto-finish either — handleBack runs
  // finishOrDiscardSession and clears activeSessionId synchronously before
  // setView('dashboard'), so by the time this effect sees the dashboard the
  // just-left session is already finished. Transition-gated via prevViewRef so
  // it never re-fires on unrelated re-renders while sitting on the dashboard.
  // NOTE: finalizeAbandonedSessions never evaluates milestones (by design) —
  // a milestone such a session crossed fires at the next real Finish.
  const prevViewRef = useRef<View | null>(null);
  useEffect(() => {
    const prev = prevViewRef.current;
    prevViewRef.current = view;
    if (view !== 'dashboard' || prev === 'dashboard') return; // only transitions INTO dashboard
    if (activeSessionId) return; // never finalize the session being worked on
    if (finalizeAbandonedSessions()) setBootRefresh(v => v + 1);
  }, [view, activeSessionId]);

  // Same sweep when the PWA returns to the foreground while already sitting on
  // the dashboard (visibilitychange fires without any view transition). Same
  // guard: inert whenever a session is active.
  useEffect(() => {
    if (view !== 'dashboard' || activeSessionId) return;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (finalizeAbandonedSessions()) setBootRefresh(v => v + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [view, activeSessionId]);

  // Pull the coach's active plan from Supabase (the primary plan path; paste
  // stays as a fallback). Inert when Supabase is unconfigured. Runs on load
  // and whenever the Plan tab is opened, so a freshly published plan version
  // is picked up. Never touches an in-progress session — the plan lives in its
  // own storage key.
  const syncActivePlan = useCallback(async () => {
    const res = await fetchActivePlan();
    if (res.changed && res.plan) setPlan(res.plan);
  }, []);

  // Once on app load.
  useEffect(() => {
    syncActivePlan();
  }, [syncActivePlan]);

  // And each time the Plan tab is opened (catch a plan published mid-session).
  useEffect(() => {
    if (view === 'plan') syncActivePlan();
  }, [view, syncActivePlan]);

  // Push finished sessions to Supabase + pull remote history down. Fires on load
  // (view starts 'dashboard') and every return to the dashboard. The PULL is
  // what hydrates a fresh container (installed PWA / native iOS app) whose
  // localStorage starts empty — it merges Supabase sessions into local; on a
  // real merge we bump bootRefresh so the dashboard re-reads. History re-reads
  // on its own each time it's opened. Cheap + idempotent when nothing's new;
  // inert until signed in.
  useEffect(() => {
    if (view !== 'dashboard') return;
    pushUnsyncedSessions(); pushUnsyncedBP();
    pullRemoteSessions().then(r => { if (r.pulled > 0) setBootRefresh(v => v + 1); });
  }, [view]);

  useEffect(() => {
    const onFocus = () => { pushUnsyncedSessions(); pushUnsyncedBP(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  // Warm the session-bookend cues (fetch + decode) so the first "Let's Go"
  // doesn't race the network. Context creation without a gesture is fine —
  // it just starts suspended; the tap resumes it.
  useEffect(() => {
    preloadSound('workoutStart');
    preloadSound('workoutComplete');
  }, []);

  const suggestedSessionId = plan ? getNextPlanSession(plan) : null;

  const handleStartWorkout = useCallback((type: WorkoutType, date: string, planSession?: PlanSession) => {
    // Persist planSession.id onto the WorkoutSession so plan rotation can
    // match deterministically next time (review M6). Free-form (non-plan)
    // sessions pass undefined and stay untagged.
    // Inside the "Let's Go" tap, so the cue's AudioContext work is gesture-backed.
    playWorkoutStartFeedback();
    const newSession = startSession(type, date, planSession?.id);
    setActiveSessionId(newSession.id);
    setActivePlanSession(planSession ?? null);
    setView(type === 'gym' ? 'gym' : 'cardio');
  }, [startSession]);

  const handleOpenPreview = useCallback((planSession: PlanSession, date: string) => {
    setPendingPreview({ planSession, date });
    setView('preview');
  }, []);

  const handleStartFromPreview = useCallback((adjusted: PlanSession) => {
    if (!pendingPreview) return;
    // Route on slot kind: a session whose slots are all cardio / intervals
    // opens the cardio surface; anything with a strength slot (including every
    // plan that sets no kind) opens GymWorkout exactly as before. Both carry
    // planSessionId via handleStartWorkout.
    handleStartWorkout(isNonStrengthSession(adjusted) ? 'cardio' : 'gym', pendingPreview.date, adjusted);
    setPendingPreview(null);
  }, [pendingPreview, handleStartWorkout]);

  const handleCancelPreview = useCallback(() => {
    setPendingPreview(null);
    setView('start');
  }, []);

  const handleWorkoutComplete = useCallback((result?: { prs?: string[]; baselines?: string[]; moments?: QueuedMoment[] }) => {
    if (result?.prs || result?.baselines) {
      setCompletedSessionPRs({ prs: result.prs ?? [], baselines: result.baselines ?? [] });
    }
    if (isEditingExisting && viewingSession) {
      if (!activeSessionId) return;
      // Reload the updated session from storage, return to session detail
      const updated = getSession(activeSessionId);
      if (updated) setViewingSession(updated);
      setActiveSessionId(null);
      setIsEditingExisting(false);
      setView('session-detail');
    } else {
      // Victory motif on a real finish only — an edit re-save (the branch
      // above) is bookkeeping, not a workout ending.
      playWorkoutCompleteFeedback();
      const moments = result?.moments ?? [];
      // Still inside the Finish tap, so warming the moment sounds here is
      // gesture-backed on iOS.
      if (moments.length > 0) {
        preloadSound('momentMilestone');
        preloadSound('momentRare');
      }
      setMomentQueue(moments);
      setView('summary');
    }
  }, [isEditingExisting, viewingSession, activeSessionId]);

  // Advance the moment queue: dismissing one reveals the next.
  const advanceMoment = useCallback(() => {
    setMomentQueue((q) => q.slice(1));
  }, []);

  // Burn a moment's fire-once key only when it is actually on screen, so a
  // queue dropped by leaving the summary re-offers what is still satisfied.
  const currentMomentKey = view === 'summary' ? momentQueue[0]?.key : undefined;
  useEffect(() => {
    if (currentMomentKey) markMomentShown(currentMomentKey);
  }, [currentMomentKey]);

  const handleCloseSummary = useCallback(() => {
    // Leaving the summary drops any moments not yet shown.
    setMomentQueue([]);
    setActiveSessionId(null);
    setCompletedSessionPRs({ prs: [], baselines: [] });
    setView('dashboard');
  }, []);

  const handleViewSession = useCallback((session: WorkoutSession) => {
    setViewingSession(session);
    setShowSessionBrief(false);
    setSessionBriefText('');
    setView('session-detail');
  }, []);

  const handleEditSession = useCallback((session: WorkoutSession) => {
    setActiveSessionId(session.id);
    setActivePlanSession(null);
    setIsEditingExisting(true);
    setView(session.type === 'gym' ? 'gym' : 'cardio');
  }, []);

  const handleCopySessionBrief = useCallback((session: WorkoutSession) => {
    const plan = getPlan();
    const brief = generateBrief(session, plan, []);
    setSessionBriefText(brief);
    setShowSessionBrief(true);
    navigator.clipboard.writeText(brief).catch(() => {});
  }, []);

  const handleBack = useCallback(() => {
    if (view === 'start') {
      setView('dashboard');
    } else if (view === 'preview') {
      setPendingPreview(null);
      setView('start');
    } else if (view === 'gym' || view === 'cardio') {
      // Leaving an active session finishes it (if anything was logged) so it
      // lands in history with a real duration instead of lingering as "In
      // Progress"; an untouched session is discarded silently. Confirm only
      // when there's logged work to commit. Editing an existing completed
      // session just returns without re-finalizing.
      const id = activeSessionId;
      const current = id ? getSession(id) : null;
      if (!isEditingExisting && current && hasLoggedData(current)) {
        if (!confirm('Finish this workout and leave? It will be saved to your history.')) return;
      }
      if (id && !isEditingExisting) finishOrDiscardSession(id);
      setActiveSessionId(null);
      setIsEditingExisting(false);
      setView('dashboard');
    } else if (view === 'history' || view === 'session-detail') {
      setViewingSession(null);
      setView(view === 'session-detail' ? 'history' : 'dashboard');
    } else {
      setView('dashboard');
    }
  }, [view, activeSessionId, isEditingExisting]);

  const handleTabChange = useCallback((tab: TabKey) => {
    if (tab === 'workout') setView('dashboard');
    else if (tab === 'history') setView('history');
    else if (tab === 'plan') setView('plan');
  }, []);

  const getViewTitle = () => {
    switch (view) {
      case 'start': return 'New Workout';
      case 'preview': return 'SESSION PREVIEW';
      case 'gym': return 'GYM SESSION';
      case 'cardio': return 'CARDIO SESSION';
      case 'history': return 'History';
      case 'plan': return 'Plan';
      case 'session-detail': return 'SESSION';
      default: return '';
    }
  };

  // These views carry their title in the nav bar using Pacifico script.
  // Workflow views deep inside a session (preview/gym/cardio/session-detail)
  // keep the Outfit 800 uppercase treatment.
  const isScriptTitle = view === 'plan' || view === 'history' || view === 'start';

  return (
    <main className="min-h-screen bg-background relative">
      {/* Global Background Effects */}
      <div className="fixed inset-0 bg-gradient-radial pointer-events-none" />
      <div className="fixed inset-0 bg-grid pointer-events-none opacity-30" />

      {/* Floating glass-pill back button — appears on scroll past the inline
          nav so the back action is always reachable (no temptation to use the
          browser back button mid-workout). Pointer-events-none on the wrapper
          so it doesn't intercept clicks elsewhere. Aligned with the content
          column via the same max-w-lg + px-4 wrapping.
          Suppressed on the in-session views (gym/cardio): those carry their own
          sticky cockpit header (WorkoutTimerBar / CardioSceneHeader), so a
          floating pill would sit on top of it AND invite an accidental
          mid-workout exit. The in-flow nav-bar Back still handles leaving. */}
      {/* Queued moments (milestones.ts) over the post-workout summary only.
          mode="wait" lets one finish exiting before the next enters, so two
          moment screens are never on screen together. */}
      <AnimatePresence mode="wait">
        {view === 'summary' && momentQueue[0] && (
          <MomentScreen
            key={momentQueue[0].key}
            moment={momentQueue[0].moment}
            onDismiss={advanceMoment}
          />
        )}
      </AnimatePresence>

      {view !== 'dashboard' && view !== 'summary' && view !== 'gym' && view !== 'cardio' && (
        <div
          className="fixed inset-x-0 z-50 pointer-events-none"
          style={{ top: 'max(env(safe-area-inset-top), 0.75rem)' }}
        >
          <div className="max-w-lg mx-auto px-4">
            <motion.button
              type="button"
              onClick={handleBack}
              aria-label="Back"
              initial={false}
              animate={{
                opacity: scrolled ? 1 : 0,
                y: scrolled ? 0 : -8,
                pointerEvents: scrolled ? 'auto' : 'none',
              }}
              transition={{ duration: 0.18 }}
              whileTap={{ scale: 0.96 }}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-bold tracking-[0.18em] uppercase"
              style={{
                background: 'rgba(255, 255, 255, 0.78)',
                color: 'var(--pump-text)',
                backdropFilter: 'blur(14px) saturate(140%)',
                WebkitBackdropFilter: 'blur(14px) saturate(140%)',
                border: '1px solid rgba(255, 255, 255, 0.55)',
                boxShadow:
                  '0 6px 18px -6px rgba(10,0,32,0.18), 0 1px 3px rgba(10,0,32,0.06)',
              }}
            >
              <ChevronLeft className="w-4 h-4" />
              Back
            </motion.button>
          </div>
        </div>
      )}

      <div className="max-w-lg mx-auto px-4 py-6 relative z-10">
        {/* Navigation Bar */}
        <AnimatePresence mode="wait">
          {view !== 'dashboard' && view !== 'summary' && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="flex items-center justify-between mb-6"
            >
              <motion.button
                onClick={handleBack}
                className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors group"
                whileHover={{ x: -4 }}
                whileTap={{ scale: 0.95 }}
              >
                <ChevronLeft className="w-5 h-5 group-hover:text-primary transition-colors" />
                <span className="font-display tracking-wider">BACK</span>
              </motion.button>

              <motion.h1
                className={
                  isScriptTitle
                    ? 'text-3xl'
                    : 'font-display text-lg tracking-[0.18em] uppercase'
                }
                style={isScriptTitle
                  ? { fontFamily: 'var(--font-pacifico), cursive', color: 'var(--pump-hot)' }
                  : { color: 'var(--pump-text)' }}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
              >
                {getViewTitle()}
              </motion.h1>

              <Sheet open={showTimer} onOpenChange={setShowTimer}>
                <SheetTrigger
                  render={
                    <motion.button
                      className="w-10 h-10 rounded-xl bg-secondary/50 flex items-center justify-center hover:bg-primary/20 hover:scale-105 transition-all text-primary"
                      whileTap={{ scale: 0.95 }}
                    />
                  }
                >
                  <TimerIcon className="w-5 h-5" />
                </SheetTrigger>
                <SheetContent side="bottom" className="h-[70vh] glass-strong border-t-2 border-primary/30">
                  <SheetHeader>
                    <SheetTitle className="font-display text-3xl tracking-wider text-gradient text-center">
                      TIMER
                    </SheetTitle>
                  </SheetHeader>
                  <Timer className="mt-6" />
                </SheetContent>
              </Sheet>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Content with View Transitions */}
        <AnimatePresence mode="wait">
          {view === 'dashboard' && (
            <motion.div
              key="dashboard"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              transition={{ duration: 0.3 }}
            >
              <Dashboard
                refreshToken={cloudSync.dataVersion + bootRefresh}
                onStartWorkout={() => setView('start')}
                onViewHistory={() => setView('history')}
                onViewSession={handleViewSession}
                onOpenPlan={() => setView('plan')}
                plan={plan}
                sync={cloudSync}
              />
            </motion.div>
          )}

          {view === 'start' && (
            <motion.div
              key="start"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.3 }}
            >
              <SessionStart
                onStart={handleStartWorkout}
                onPreview={handleOpenPreview}
                plan={plan}
                suggestedSessionId={suggestedSessionId}
              />
            </motion.div>
          )}

          {view === 'preview' && pendingPreview && plan && (
            <motion.div
              key="preview"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.3 }}
            >
              <SessionPreview
                plan={plan}
                planSession={pendingPreview.planSession}
                onStart={handleStartFromPreview}
                onCancel={handleCancelPreview}
              />
            </motion.div>
          )}

          {view === 'gym' && activeSessionId && (
            <motion.div
              key="gym"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.3 }}
            >
              <GymWorkout
                sessionId={activeSessionId}
                planSession={activePlanSession}
                onComplete={handleWorkoutComplete}
              />
            </motion.div>
          )}

          {view === 'cardio' && activeSessionId && (
            <motion.div
              key="cardio"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.3 }}
            >
              <CardioWorkout
                sessionId={activeSessionId}
                planSession={activePlanSession}
                onComplete={handleWorkoutComplete}
              />
            </motion.div>
          )}

          {view === 'summary' && activeSessionId && (getSession(activeSessionId) || session) && (
            <motion.div
              key="summary"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              transition={{ duration: 0.4, type: 'spring' }}
            >
              <SessionSummary
                session={(activeSessionId ? getSession(activeSessionId) : null) ?? session!}
                onClose={handleCloseSummary}
                newPRs={completedSessionPRs.prs}
                newBaselines={completedSessionPRs.baselines}
              />
            </motion.div>
          )}

          {view === 'history' && (
            <motion.div
              key="history"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.3 }}
            >
              <WorkoutHistory
                onBack={() => setView('dashboard')}
                onViewSession={handleViewSession}
              />
            </motion.div>
          )}

          {view === 'plan' && (
            <motion.div
              key="plan"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.3 }}
            >
              <PlanView
                plan={plan}
                onPlanLoaded={(p) => setPlan(p)}
                onPlanCleared={() => setPlan(null)}
              />
            </motion.div>
          )}

          {view === 'session-detail' && viewingSession && (
            <motion.div
              key="session-detail"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.3 }}
            >
              <SessionDetailView
                session={viewingSession}
                onBack={() => {
                  setViewingSession(null);
                  setView('history');
                }}
                onEdit={() => handleEditSession(viewingSession)}
                onCopyBrief={() => handleCopySessionBrief(viewingSession)}
                showBrief={showSessionBrief}
                brief={sessionBriefText}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Persistent bottom tab bar on root views only */}
      {activeTab(view) && (
        <BottomTabBar active={activeTab(view)!} onChange={handleTabChange} />
      )}
    </main>
  );
}

// Plan View — dedicated tab for managing the TrainerPlan JSON
function PlanView({
  plan,
  onPlanLoaded,
  onPlanCleared,
}: {
  plan: TrainerPlan | null;
  onPlanLoaded: (plan: TrainerPlan) => void;
  onPlanCleared: () => void;
}) {
  return (
    <div className="space-y-6 pb-28">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <PlanLoader
          currentPlan={plan}
          onPlanLoaded={onPlanLoaded}
          onPlanCleared={onPlanCleared}
        />
      </motion.div>
    </div>
  );
}

// Session Detail View Component
function SessionDetailView({
  session,
  onBack,
  onEdit,
  onCopyBrief,
  showBrief,
  brief,
}: {
  session: WorkoutSession;
  onBack: () => void;
  onEdit: () => void;
  onCopyBrief: () => void;
  showBrief: boolean;
  brief: string;
}) {
  const [copied, setCopied] = useState(false);
  const briefRef = useRef<HTMLDivElement>(null);

  const handleCopy = () => {
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
    onCopyBrief();
    setTimeout(() => briefRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
  };

  const formatDate = (dateStr: string): string => {
    return parseSessionDate(dateStr).toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const formatTime = (seconds: number): string => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const isGym = session.type === 'gym';

  return (
    <div className="space-y-6 pb-24">
      {/* Header */}
      <motion.div
        className="text-center"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <motion.div
          className={`w-20 h-20 rounded-2xl flex items-center justify-center mb-4 mx-auto ${
            isGym ? 'bg-primary/20 text-primary' : 'bg-accent/20 text-accent'
          }`}
          initial={{ scale: 0 }}
          animate={{ scale: 1, rotate: [0, 10, -10, 0] }}
          transition={{ duration: 0.5 }}
        >
          {isGym ? <Dumbbell className="w-10 h-10" /> : <Activity className="w-10 h-10" />}
        </motion.div>
        <h1 className="font-display text-3xl tracking-[0.12em] uppercase" style={{ color: 'var(--pump-text)' }}>
          {sessionLabel(session, getPlan())}
        </h1>
        <p className="text-sm mt-2" style={{ color: 'var(--pump-text-dim)' }}>{formatDate(session.date)}</p>
      </motion.div>

      {/* Gym Exercises */}
      {session.type === 'gym' && session.exercises && (
        <motion.div
          className="space-y-3"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2 }}
        >
          {session.exercises.map((exercise, index) => (
            <motion.div
              key={exercise.id}
              className="rounded-2xl p-4"
              style={{ background: '#FFFFFF', boxShadow: '0 1px 3px rgba(10,0,32,0.05)' }}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.2 + index * 0.05 }}
            >
              <h3 className="font-display text-lg tracking-[0.05em] mb-3" style={{ color: 'var(--pump-text)' }}>
                {exercise.name}
              </h3>
              <div className="space-y-1.5">
                {exercise.sets.map((set, i) => (
                  <div
                    key={i}
                    className="flex justify-between items-center py-2 px-3 rounded-lg"
                    style={{ background: set.isWarmup ? 'rgba(10,0,32,0.04)' : 'var(--pump-bg-input)' }}
                  >
                    <span className="text-[10px] tracking-[0.18em] uppercase font-bold" style={{ color: 'var(--pump-text-dim)' }}>
                      {set.isWarmup ? 'Warmup' : `Set ${i + 1}`}
                    </span>
                    <span className="tabular-nums font-display" style={{ color: 'var(--pump-text)' }}>
                      {set.isBodyweight ? 'BW' : fmtWeight(set.weight)} × {set.reps}
                    </span>
                  </div>
                ))}
              </div>
              {exercise.notes && (
                <p className="text-sm text-muted-foreground mt-3 italic border-l-2 border-primary/30 pl-3">
                  {exercise.notes}
                </p>
              )}
            </motion.div>
          ))}
        </motion.div>
      )}

      {/* Cardio Activities, for any session type. A gym session can carry a
          finisher logged in its CARDIO section, so type alone doesn't gate it. */}
      {session.cardio && session.cardio.length > 0 && (
        <motion.div
          className="space-y-3"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2 }}
        >
          {session.cardio.map((entry, index) => (
            <motion.div
              key={entry.id}
              className="glass rounded-xl p-4"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.2 + index * 0.05 }}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xl tracking-wider capitalize">
                  {entry.activity}
                </h3>
                <span className="font-display text-2xl text-accent text-glow-hot">
                  {entry.distance != null ? `${entry.distance} mi` : entry.duration != null ? `${Math.floor(entry.duration / 60)}m` : '—'}
                </span>
              </div>
              <p className="text-sm text-muted-foreground mt-2">
                <span className="tabular-nums">{entry.duration != null ? formatTime(entry.duration) : '—'}</span>
                {entry.distance != null && entry.duration != null && (
                  <>
                    <span className="mx-2">·</span>
                    <span className="tabular-nums text-accent">
                      {Math.floor(entry.duration / entry.distance / 60)}:
                      {Math.round((entry.duration / entry.distance) % 60).toString().padStart(2, '0')}/mi
                    </span>
                  </>
                )}
                {entry.incline != null && <span className="tabular-nums text-muted-foreground">{entry.incline}% incline</span>}
              </p>
              {entry.notes && (
                <p className="text-sm text-muted-foreground mt-3 italic border-l-2 border-accent/30 pl-3">
                  {entry.notes}
                </p>
              )}
            </motion.div>
          ))}
        </motion.div>
      )}

      {/* Logged intervals, for any session type. Plan intervals sessions open
          the cardio surface and may have no cardio entries at all, so without
          this they would read as empty. Same card + row pattern as exercises. */}
      {session.intervals && session.intervals.length > 0 && (
        <motion.div
          className="space-y-3"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.25 }}
        >
          {session.intervals.map((iv, index) => (
            <motion.div
              key={iv.id}
              className="rounded-2xl p-4"
              style={{ background: '#FFFFFF', boxShadow: '0 1px 3px rgba(10,0,32,0.05)' }}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.25 + index * 0.05 }}
            >
              <div className="flex items-baseline justify-between gap-3 mb-3">
                <h3 className="font-display text-lg tracking-[0.05em]" style={{ color: 'var(--pump-text)' }}>
                  {iv.name}
                </h3>
                <span className="tabular-nums font-display" style={{ color: 'var(--pump-purple)' }}>
                  {formatTime(iv.totalDuration)}
                </span>
              </div>
              <div className="space-y-1.5">
                {iv.sequence.blocks.map((block, bi) => (
                  <div
                    key={block.id}
                    className="flex justify-between items-center py-2 px-3 rounded-lg"
                    style={{ background: 'var(--pump-bg-input)' }}
                  >
                    <span className="text-[10px] tracking-[0.18em] uppercase font-bold" style={{ color: 'var(--pump-text-dim)' }}>
                      {iv.sequence.blocks.length > 1 ? `Block ${bi + 1}` : 'Intervals'}
                    </span>
                    <span className="tabular-nums font-display" style={{ color: 'var(--pump-text)' }}>
                      {block.steps.map((st) => `${st.duration}s`).join(' / ')} × {block.rounds}
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>
          ))}
        </motion.div>
      )}

      {/* Feel + Notes — editable here so they can be set/changed AFTER a
          session is finished (e.g. one auto-finished via Back, which never
          reached the post-workout summary editor). Writes through to storage
          via patchSession. */}
      <FeelAndNotesEditor key={session.id} session={session} />

      {/* Back Button */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.45 }}
      >
        <Button
          onClick={onBack}
          variant="outline"
          className="w-full h-14 font-display text-lg tracking-wider hover:border-primary/50 transition-all"
        >
          BACK TO HISTORY
        </Button>
      </motion.div>

      {/* Edit Session */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5 }}
      >
        <Button
          onClick={onEdit}
          variant="outline"
          className="w-full h-14 font-display text-lg tracking-widest border-2 hover:border-primary/50 hover:bg-primary/5 transition-all"
        >
          <Pencil className="w-5 h-5 mr-2" />
          EDIT SESSION
        </Button>
      </motion.div>

      {/* Copy Brief for Trainer */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.55 }}
        className="space-y-3"
      >
        <Button
          onClick={handleCopy}
          variant="outline"
          className="w-full h-14 font-display text-lg tracking-widest border-2 hover:border-primary/50 hover:bg-primary/5 transition-all"
        >
          {copied ? (
            <>
              <Check className="w-5 h-5 mr-2 text-primary" />
              COPIED! PASTE INTO HEALTH PROJECT
            </>
          ) : (
            <>
              <Send className="w-5 h-5 mr-2" />
              COPY WORKOUT SUMMARY FOR TRAINER
            </>
          )}
        </Button>
        {showBrief && (
          <div ref={briefRef} className="glass rounded-2xl p-4 space-y-2">
            <p className="text-xs tracking-[0.2em] text-muted-foreground uppercase">
              YOUR BRIEF — paste into Health Project
            </p>
            <textarea
              readOnly
              value={brief}
              className="w-full min-h-[200px] bg-background/50 border border-white/10 rounded-xl p-3 tabular-nums text-xs text-foreground resize-none focus:outline-none focus:border-primary/50"
              onFocus={(e) => e.target.select()}
            />
          </div>
        )}
      </motion.div>
    </div>
  );
}

// Editable feel rating + session notes for a finished session. Mirrors the
// post-workout SessionSummary controls so these stay editable from history —
// the only path to set them on a session that was auto-finished via Back.
// Both write straight to localStorage via patchSession (source of truth the
// BRIEF + Supabase sweep read). Keyed by session id so switching sessions
// re-seeds the local state.
function FeelAndNotesEditor({ session }: { session: WorkoutSession }) {
  const [feel, setFeel] = useState<number | undefined>(session.feelScore);
  const [notes, setNotes] = useState(session.notes ?? '');

  const handleFeel = (n: number) => {
    const next = feel === n ? undefined : n;
    setFeel(next);
    patchSession(session.id, { feelScore: next });
  };

  const handleNotesBlur = () => {
    const trimmed = notes.trim();
    if (trimmed !== (session.notes?.trim() ?? '')) {
      patchSession(session.id, { notes: trimmed });
    }
  };

  return (
    <motion.div
      className="rounded-2xl p-4 space-y-4"
      style={{ background: '#FFFFFF', boxShadow: '0 1px 3px rgba(10,0,32,0.05)' }}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.4 }}
    >
      <div>
        <div className="flex items-center justify-between mb-3">
          <p className="text-[11px] tracking-[0.25em] uppercase font-bold" style={{ color: 'var(--pump-cyan-deep)' }}>
            How did it feel?
          </p>
          <p className="text-xs italic" style={{ color: 'var(--pump-text-mid)' }}>Goes to your trainer</p>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {FEEL_OPTIONS.map(({ n, label }) => {
            const active = feel === n;
            return (
              <button
                key={n}
                type="button"
                onClick={() => handleFeel(n)}
                aria-pressed={active}
                aria-label={`Feel ${n} of 5 — ${label}`}
                className="rounded-xl py-2.5 flex flex-col items-center gap-0.5 transition-all active:scale-95"
                style={
                  active
                    ? { background: 'var(--pump-grad-hot)', color: '#fff', boxShadow: '0 4px 14px -4px rgba(255,0,128,0.55)' }
                    : { background: 'var(--pump-bg-input)', color: 'var(--pump-text-mid)', border: '1px solid var(--pump-border-card)' }
                }
              >
                <span className="font-display tabular-nums text-lg">{n}</span>
                <span className="text-[9px] tracking-[0.15em] uppercase font-bold">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="detail-session-notes"
          className="text-xs tracking-[0.2em] uppercase tabular-nums"
          style={{ color: 'var(--pump-cyan-deep)' }}
        >
          Session notes for trainer
        </label>
        <textarea
          id="detail-session-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={handleNotesBlur}
          placeholder="Energy, form, soreness, anything worth flagging…"
          className="w-full min-h-[96px] rounded-xl p-3 text-sm resize-none focus:outline-none transition-colors"
          style={{
            background: 'var(--pump-bg-input)',
            border: '1px solid var(--pump-border-card)',
            color: 'var(--pump-text)',
          }}
          rows={3}
        />
      </div>
    </motion.div>
  );
}

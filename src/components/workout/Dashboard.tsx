'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Dumbbell, Activity, Download, Upload, ClipboardList, ChevronRight, Heart } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Button } from '@/components/ui/button';
import { SceneImage } from '@/components/ui/scene-image';
import { getRecentSessions, getWorkoutStats, exportData, importMergeData, isWorkingSet } from '@/lib/storage';
import { WorkoutSession, TrainerPlan } from '@/lib/types';
import { parseSessionDate, sessionLabel } from '@/lib/utils';
import { BloodPressureSheet } from './BloodPressureSheet';
import { fetchPRs, getCachedPRs, currentBestPerExercise, type CuratedPR } from '@/lib/prs-sync';
import type { CloudSync } from '@/hooks/useCloudSync';

interface DashboardProps {
  onStartWorkout: () => void;
  onViewHistory: () => void;
  onViewSession: (session: WorkoutSession) => void;
  onOpenPlan: () => void;
  plan: TrainerPlan | null;
  sync: CloudSync;
  // Bumps when stored data changes out-of-band (cold-start cleanup, a cloud
  // sync merge). Used to re-derive the localStorage-backed views WITHOUT
  // remounting the dashboard — remounting replays every entry animation, which
  // looked like the screen flashing several times on load.
  refreshToken: number;
}

export function Dashboard({ onStartWorkout, onViewHistory, onViewSession, onOpenPlan, plan, sync, refreshToken }: DashboardProps) {
  // refreshToken is the cache key: these read from localStorage (opaque to the
  // deps linter), so we recompute whenever it signals an out-of-band change.
  const stats = useMemo(() => { void refreshToken; return getWorkoutStats(); }, [refreshToken]);
  const recentSessions = useMemo(() => { void refreshToken; return getRecentSessions(5); }, [refreshToken]);
  // Records come from the curated Supabase `prs` table (cached locally for
  // instant first paint). The local PersonalRecord store is no longer read
  // here — it stays only for the in-session "new best" badge.
  const [prsAll, setPrsAll] = useState<CuratedPR[]>(() => getCachedPRs());
  useEffect(() => {
    let cancelled = false;
    fetchPRs().then(fresh => { if (!cancelled) setPrsAll(fresh); });
    return () => { cancelled = true; };
  }, [refreshToken]);
  const prs = useMemo(() => currentBestPerExercise(prsAll), [prsAll]);

  const [showBP, setShowBP] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-importing the same file
    if (!file) return;
    try {
      const text = await file.text();
      const res = importMergeData(text);
      if (res.ok) {
        alert(`Restored — ${res.sessions} workout${res.sessions === 1 ? '' : 's'} now on this device.`);
        window.location.reload();
      } else {
        alert(`Import failed: ${res.error ?? 'unknown error'}`);
      }
    } catch {
      alert('Could not read that file.');
    }
  };

  // Status line for EXPORT, on both paths. On native the clipboard result is
  // spelled out so a failure never looks like success. On web the page can't
  // see whether the browser saved the file, so it says "Downloading".
  const [exportStatus, setExportStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const exportStatusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (exportStatusTimer.current) clearTimeout(exportStatusTimer.current); }, []);

  const showExportStatus = (ok: boolean, text: string) => {
    if (exportStatusTimer.current) clearTimeout(exportStatusTimer.current);
    setExportStatus({ ok, text });
    // Success fades on its own; an error stays until the next tap.
    if (ok) exportStatusTimer.current = setTimeout(() => setExportStatus(null), 4000);
  };

  const handleExport = async () => {
    const json = exportData();
    // Every stored session, the same set the JSON carries (content-free ones
    // included, since EXPORT is a full backup).
    const count = stats.storedSessions;
    const noun = `session${count === 1 ? '' : 's'}`;

    // iOS WKWebView ignores <a download>, so inside the Capacitor app the
    // download below is a silent no-op. Native copies the JSON to the
    // clipboard instead, which WKWebView does support.
    if (Capacitor.isNativePlatform()) {
      if (!navigator.clipboard?.writeText) {
        showExportStatus(false, `Clipboard isn't available here. Nothing was copied.`);
        return;
      }
      try {
        // Called before any other await so the tap still counts as the
        // user gesture the clipboard requires.
        await navigator.clipboard.writeText(json);
        showExportStatus(true, `Copied ${count} ${noun} to the clipboard.`);
      } catch {
        showExportStatus(false, `Couldn't copy to the clipboard. Nothing was copied.`);
      }
      return;
    }

    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const filename = `pump-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showExportStatus(true, `Downloading ${count} ${noun} as ${filename}.`);
  };

  const formatDate = (dateStr: string): string => {
    const date = parseSessionDate(dateStr);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';

    return date.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatDuration = (start: string, end?: string): string => {
    if (!end) return '--';
    const minutes = Math.round(
      (new Date(end).getTime() - new Date(start).getTime()) / 1000 / 60
    );
    if (minutes < 60) return `${minutes}m`;
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  };

  const formatVolume = (vol: number): string => {
    if (vol >= 1000000) return `${(vol / 1000000).toFixed(1)}M`;
    if (vol >= 1000) return `${(vol / 1000).toFixed(0)}K`;
    return vol.toString();
  };

  return (
    <div className="min-h-screen pb-28 relative">
      {/* Subtle warm radial glow (light theme) */}
      <div className="fixed inset-0 bg-gradient-radial pointer-events-none" />
      <div className="fixed inset-0 bg-grid pointer-events-none opacity-60" />

      {/* Hot-pink ambient halo behind the hero */}
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[600px] max-w-full h-[400px] bg-[color:var(--pump-hot)]/10 rounded-full blur-[120px] pointer-events-none" />

      <div className="relative z-10 space-y-6">
        {/* Brand hero — neon "Pump" header treatment. The single brand moment,
            dashboard-only. */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          className="-mx-4 -mt-6"
        >
          {/* Layered hero (2027 refresh): the sunset scene breathes behind a
              separate wordmark layer — the old pump-header.png baked them
              together, so the scene could never move. One Ken Burns layer per
              screen (this is the dashboard's). */}
          <div className="relative w-full overflow-hidden" style={{ aspectRatio: '3 / 1' }}>
            <SceneImage src="/pump-scene-hero.jpg" kenBurns />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/pump-wordmark-script.png"
              alt="PUMP"
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[58%] h-auto select-none"
              draggable={false}
            />
          </div>
        </motion.div>

        {/* Plan chip + inline BP heart button — one row, per mockup §01.
            Plan chip expands; BP is a compact hot-gradient heart so the BP
            log is one tap from anywhere but doesn't take a full row. */}
        <motion.div
          className="flex items-center gap-2 pr-[max(0.25rem,env(safe-area-inset-right))]"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
        >
          <motion.button
            onClick={onOpenPlan}
            // min-w-0: this flex item must be allowed to shrink below its
            // content width, or a long plan name refuses to truncate and shoves
            // the BP heart button off the right edge (clipped by overflow-x).
            className="flex-1 min-w-0 flex items-center gap-3 rounded-2xl px-4 py-3 text-left"
            style={{ background: '#FFFFFF', boxShadow: '0 1px 3px rgba(10,0,32,0.06)' }}
            whileTap={{ scale: 0.99 }}
          >
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: 'rgba(0,168,158,0.10)', color: 'var(--pump-cyan-deep)' }}>
              <ClipboardList className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] tracking-[0.2em] uppercase font-bold" style={{ color: 'var(--pump-text-dim)' }}>
                {plan ? 'Active plan' : 'No plan loaded'}
              </p>
              <p className="text-sm font-semibold truncate" style={{ color: 'var(--pump-text)' }}>
                {plan ? `${plan.name} · v${plan.version}` : 'Paste a trainer plan →'}
              </p>
            </div>
            <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--pump-text-dim)' }} />
          </motion.button>
          <motion.button
            type="button"
            onClick={() => setShowBP(true)}
            aria-label="Log blood pressure"
            whileTap={{ scale: 0.96 }}
            className="shrink-0 w-12 h-12 rounded-2xl flex items-center justify-center"
            style={{
              background: 'var(--pump-grad-hot)',
              boxShadow: '0 6px 16px -8px rgba(255,0,128,0.55)',
              color: '#fff',
            }}
          >
            <Heart className="w-5 h-5" />
          </motion.button>
        </motion.div>

        {/* Start Workout CTA */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.3, duration: 0.4 }}
        >
          <Button
            onClick={onStartWorkout}
            className="w-full h-20 text-3xl tracking-wide relative overflow-hidden group touch-target text-white border-0 shadow-[0_0_24px_rgba(255,0,128,0.35),0_0_60px_rgba(255,0,128,0.12)]"
            style={{
              background: 'var(--pump-grad-hot)',
              fontFamily: 'var(--font-pacifico), cursive',
            }}
            size="lg"
          >
            <span className="relative z-10">Let&rsquo;s Go</span>
            <div aria-hidden className="absolute inset-0 animate-shimmer-sweep" />
          </Button>
        </motion.div>

        {/* Stats Grid */}
        <motion.div
          className="grid grid-cols-3 gap-3"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
        >
          <StatCard
            value={stats.totalSessions}
            label="WORKOUTS"
            delay={0}
            onClick={onViewHistory}
          />
          <StatCard
            value={prs.length}
            label="RECORDS"
            accent
            delay={1}
          />
          <StatCard
            value={formatVolume(stats.totalVolume)}
            label="LBS MOVED"
            delay={2}
          />
        </motion.div>

        {/* BP entry lives inline with the plan chip above (mockup §01).
            The full-width "Log a reading" card was an interim layout — removed
            so the BP affordance stays compact and the dashboard flows hero →
            chip+BP → CTA → stats → recent → PR, matching the mockup. */}

        {/* Recent Workouts */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-xl tracking-[0.12em] uppercase" style={{ color: 'var(--pump-text)' }}>
              Recent
            </h2>
            {recentSessions.length > 0 && (
              <button
                onClick={onViewHistory}
                className="text-xs tracking-[0.18em] uppercase font-bold transition-colors"
                style={{ color: 'var(--pump-cyan-deep)' }}
              >
                View all
              </button>
            )}
          </div>

          {recentSessions.length === 0 ? (
            <EmptyState onStart={onStartWorkout} />
          ) : (
            <div className="space-y-2">
              {/* Featured "Last Session" recap — recommissions the slot that used
                  to show the first-run scene. A glanceable celebration of the
                  most recent (just-finished) workout with its key stats. */}
              <LastSessionCard
                session={recentSessions[0]}
                plan={plan}
                onView={() => onViewSession(recentSessions[0])}
              />
              {recentSessions.slice(1).map((session, index) => (
                <motion.button
                  key={session.id}
                  onClick={() => onViewSession(session)}
                  className="w-full text-left flex items-center gap-3 rounded-2xl p-3 transition-all"
                  style={{ background: '#FFFFFF', boxShadow: '0 1px 3px rgba(10,0,32,0.05)' }}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.56 + index * 0.06 }}
                  whileTap={{ scale: 0.99 }}
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    session.type === 'gym' ? 'text-[color:var(--pump-hot)]' : 'text-[color:var(--pump-cyan-deep)]'
                  }`}
                    style={{ background: session.type === 'gym' ? 'rgba(255,0,128,0.08)' : 'rgba(0,168,158,0.10)' }}>
                    {session.type === 'gym' ? <Dumbbell className="w-5 h-5" /> : <Activity className="w-5 h-5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold truncate" style={{ color: 'var(--pump-text)' }}>{sessionLabel(session, plan)}</span>
                      {!session.completed && (
                        <span className="text-[10px] tracking-wider uppercase px-2 py-0.5 rounded-full font-bold shrink-0"
                          style={{ background: 'rgba(0,168,158,0.12)', color: 'var(--pump-cyan-deep)' }}>
                          In Progress
                        </span>
                      )}
                    </div>
                    <p className="text-xs" style={{ color: 'var(--pump-text-dim)' }}>
                      {formatDate(session.date)}
                      {session.endTime ? ` · ${formatDuration(session.startTime, session.endTime)}` : ''}
                    </p>
                  </div>
                  {/* Right-side stats, same pattern as the History rows: each
                      stat only when the session has that content, so an
                      intervals-only session never reads "0 exercises" / "0.0 mi". */}
                  <div className="text-right">
                    {session.type === 'gym' && session.exercises && session.exercises.length > 0 && (
                      <p className="text-sm tabular-nums" style={{ color: 'var(--pump-text-mid)' }}>
                        {session.exercises.length} exercises
                      </p>
                    )}
                    {session.type === 'cardio' && session.cardio && session.cardio.length > 0 && (
                      <p className="text-sm tabular-nums" style={{ color: 'var(--pump-cyan-deep)' }}>
                        {session.cardio.reduce((sum, c) => sum + (c.distance ?? 0), 0).toFixed(1)} mi
                      </p>
                    )}
                    {session.intervals && session.intervals.length > 0 && (() => {
                      const secs = session.intervals.reduce((sum, iv) => sum + iv.totalDuration, 0);
                      return (
                        <p className="text-sm tabular-nums" style={{ color: 'var(--pump-purple)' }}>
                          {session.intervals.length} {session.intervals.length === 1 ? 'interval' : 'intervals'} · {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}
                        </p>
                      );
                    })()}
                  </div>
                </motion.button>
              ))}
            </div>
          )}
        </motion.div>

        {/* Personal Records — featured Latest PR on the darker motif, then a calm
            list of the next-best below. */}
        {prs.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.7 }}
          >
            <h2 className="font-display text-xl tracking-[0.12em] uppercase mb-3" style={{ color: 'var(--pump-text)' }}>
              Personal Records
            </h2>

            {/* Featured: Latest PR — dark navy/purple motif */}
            <div className="relative overflow-hidden rounded-2xl"
              style={{
                background: 'linear-gradient(135deg, #0A0020 0%, #180845 50%, #3a0868 100%)',
                boxShadow: '0 6px 24px -8px rgba(139,0,255,0.5), inset 0 0 0 1px rgba(0,255,238,0.15)',
              }}>
              {/* Cyan horizon line — the one V2 accent */}
              <div className="absolute inset-x-4 top-3 h-px" style={{
                background: 'linear-gradient(90deg, transparent, rgba(0,255,238,0.6), transparent)',
                boxShadow: '0 0 8px rgba(0,255,238,0.4)',
              }} />
              <div className="px-5 py-5 text-center relative">
                <p className="text-[10px] tracking-[0.3em] uppercase font-bold"
                  style={{ color: 'rgba(0,255,238,0.85)' }}>
                  Latest Personal Record
                </p>
                <p className="text-white text-3xl mt-2 leading-tight"
                  style={{ fontFamily: 'var(--font-pacifico), cursive', textShadow: '0 0 18px rgba(255,0,128,0.55), 0 0 36px rgba(139,0,255,0.4)' }}>
                  {prs[0].exercise}
                </p>
                <p className="text-white font-display text-3xl tabular-nums mt-1"
                  style={{ textShadow: '0 0 12px rgba(0,255,238,0.45)' }}>
                  {prs[0].weight} × {prs[0].reps}
                </p>
                <p className="text-[11px] tracking-wider uppercase mt-2 font-semibold" style={{ color: 'rgba(255,255,255,0.5)' }}>
                  {parseSessionDate(prs[0].achievedOn).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                </p>
              </div>
            </div>

            {/* Next-best PRs — calm list below the featured one */}
            {prs.length > 1 && (
              <div className="mt-3 space-y-2">
                {prs.slice(1, 7).map((pr, index) => (
                  <motion.div
                    key={`${pr.exercise}-${pr.kind}`}
                    className="flex items-center gap-3 rounded-2xl p-3"
                    style={{ background: '#FFFFFF', boxShadow: '0 1px 2px rgba(10,0,32,0.05)' }}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.8 + index * 0.05 }}
                  >
                    <span className="flex-1 text-sm font-medium truncate" style={{ color: 'var(--pump-text)' }}>{pr.exercise}</span>
                    <span className="tag tag--pr tabular-nums">{pr.weight}×{pr.reps}</span>
                    <span
                      className="text-[9px] tracking-[0.15em] uppercase font-bold rounded-full px-1.5 py-0.5"
                      style={{
                        background: pr.kind === 'load' ? 'rgba(255,0,128,0.10)' : 'rgba(0,168,158,0.12)',
                        color: pr.kind === 'load' ? 'var(--pump-hot)' : 'var(--pump-cyan-deep)',
                      }}
                    >
                      {pr.kind}
                    </span>
                    <span className="text-[10px] tracking-wider tabular-nums shrink-0" style={{ color: 'var(--pump-text-dim)' }}>
                      {parseSessionDate(pr.achievedOn).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </span>
                  </motion.div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* CloudSyncCard hidden in Pass 2 — the Upstash sync is being retired.
            Sessions sync to Supabase automatically; status is surfaced on the
            workout-complete screen ("Synced to trainer"). Component is kept in
            the codebase for the Phase 2 cleanup. */}

        {/* Backup — export here, import on another device (e.g. the installed
            PWA, whose localStorage starts empty) to bring your full history
            over. Import merges (union by id), so it's safe to re-run. */}
        <motion.div
          className="grid grid-cols-2 gap-3"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.9 }}
        >
          <Button
            onClick={handleExport}
            variant="outline"
            className="w-full font-display tracking-wider border-dashed border opacity-50 hover:opacity-100 transition-opacity"
          >
            <Download className="w-4 h-4 mr-2" />
            EXPORT
          </Button>
          <Button
            onClick={() => importInputRef.current?.click()}
            variant="outline"
            className="w-full font-display tracking-wider border-dashed border opacity-50 hover:opacity-100 transition-opacity"
          >
            <Upload className="w-4 h-4 mr-2" />
            IMPORT
          </Button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          {/* Local count, so what EXPORT carries can be checked at a glance
              (local and Supabase can disagree). Same source as the export:
              every session in the local store. */}
          <p className="col-span-2 text-[11px] tracking-wider uppercase text-muted-foreground tabular-nums text-center">
            {stats.storedSessions} session{stats.storedSessions === 1 ? '' : 's'} on this device
          </p>
          {/* Always mounted so screen readers announce the text change; sr-only
              while empty so it doesn't add a grid row. */}
          <p
            role="status"
            className={
              exportStatus
                ? `col-span-2 text-xs text-center ${exportStatus.ok ? 'text-muted-foreground' : 'text-destructive'}`
                : 'sr-only'
            }
          >
            {exportStatus?.text}
          </p>
        </motion.div>
      </div>

      <BloodPressureSheet open={showBP} onOpenChange={setShowBP} />
    </div>
  );
}

// Stat Card Component
function StatCard({
  value,
  label,
  accent = false,
  delay = 0,
  onClick,
}: {
  value: string | number;
  label: string;
  accent?: boolean;
  delay?: number;
  onClick?: () => void;
}) {
  return (
    <motion.div
      className={`${accent ? 'surface-warm--hot' : 'surface-warm'} rounded-2xl p-4 text-center ${onClick ? 'cursor-pointer' : ''}`}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: 0.4 + delay * 0.1 }}
      whileTap={onClick ? { scale: 0.97 } : undefined}
      onClick={onClick}
    >
      <p className="font-display text-3xl tabular-nums"
        style={{ color: accent ? 'var(--pump-hot)' : 'var(--pump-text)' }}>
        {value}
      </p>
      <p className="text-[10px] tracking-[0.18em] uppercase mt-1 font-bold"
        style={{ color: 'var(--pump-text-dim)' }}>
        {label}
      </p>
    </motion.div>
  );
}

// Last Session recap — the featured top card in the Recent list once history
// exists (recommissions the slot the first-run scene used to occupy). A
// glanceable celebration of the most recent / just-finished workout: session
// label + the three key stats, tapping into its detail. Calm by design (no
// resting glow, per the Volume System) — the numbers carry the moment.
function LastSessionCard({
  session,
  plan,
  onView,
}: {
  session: WorkoutSession;
  plan: TrainerPlan | null;
  onView: () => void;
}) {
  const isGym = session.type === 'gym';
  const date = parseSessionDate(session.date);
  const isToday = date.toDateString() === new Date().toDateString();

  const durMin = session.endTime
    ? Math.round((new Date(session.endTime).getTime() - new Date(session.startTime).getTime()) / 60000)
    : null;
  const durLabel = durMin == null ? '—' : durMin < 60 ? `${durMin}m` : `${Math.floor(durMin / 60)}h ${durMin % 60}m`;

  const workingSets = session.exercises?.flatMap((e) => e.sets).filter(isWorkingSet) ?? [];
  const volume = workingSets.reduce((s, set) => s + set.weight * set.reps, 0);
  const volLabel = volume >= 1000 ? `${(volume / 1000).toFixed(0)}K` : `${volume}`;
  const distance = session.cardio?.reduce((s, c) => s + (c.distance ?? 0), 0) ?? 0;

  // Logged intervals. A plan intervals session has no lifting and no cardio,
  // so its tiles become interval stats instead of zeros. Alongside lifting or
  // cardio, intervals show as a caption line under the tiles (the History row
  // pattern), keeping the three-tile grid readable at phone width.
  const intervalCount = session.intervals?.length ?? 0;
  const intervalSecs = session.intervals?.reduce((s, iv) => s + iv.totalDuration, 0) ?? 0;
  const intervalTime = `${Math.floor(intervalSecs / 60)}:${String(intervalSecs % 60).padStart(2, '0')}`;
  const intervalsOnly = intervalCount > 0 && !session.exercises?.length && !session.cardio?.length;

  const stats = intervalsOnly
    ? [
        { v: durLabel, l: 'Time' },
        { v: String(intervalCount), l: intervalCount === 1 ? 'Interval' : 'Intervals' },
        { v: intervalTime, l: 'Interval time' },
      ]
    : isGym
    ? [
        { v: durLabel, l: 'Time' },
        { v: String(workingSets.length), l: 'Sets' },
        { v: volume > 0 ? volLabel : '—', l: 'Lbs' },
      ]
    : [
        { v: durLabel, l: 'Time' },
        { v: distance > 0 ? distance.toFixed(1) : '—', l: 'Miles' },
        { v: String(session.cardio?.length ?? 0), l: 'Activities' },
      ];

  const tint = isGym ? 'var(--pump-hot)' : 'var(--pump-cyan-deep)';

  return (
    <motion.button
      type="button"
      onClick={onView}
      className="w-full text-left rounded-2xl overflow-hidden"
      style={{ background: '#FFFFFF', boxShadow: '0 4px 16px -6px rgba(10,0,32,0.12)' }}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.5 }}
      whileTap={{ scale: 0.99 }}
    >
      <div className="flex items-center gap-3 px-4 pt-4">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: isGym ? 'rgba(255,0,128,0.08)' : 'rgba(0,168,158,0.10)', color: tint }}
        >
          {isGym ? <Dumbbell className="w-5 h-5" /> : <Activity className="w-5 h-5" />}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] tracking-[0.2em] uppercase font-bold" style={{ color: tint }}>
            {isToday ? 'Just finished' : 'Last session'}
          </p>
          <p className="font-semibold truncate" style={{ color: 'var(--pump-text)' }}>
            {sessionLabel(session, plan)}
          </p>
        </div>
        <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--pump-text-dim)' }} />
      </div>
      <div className="grid grid-cols-3 gap-2 px-4 pb-4 pt-3">
        {stats.map((s) => (
          <div key={s.l} className="text-center">
            <p className="font-display text-2xl tabular-nums" style={{ color: 'var(--pump-text)' }}>
              {s.v}
            </p>
            <p className="text-[9px] tracking-[0.18em] uppercase font-bold mt-0.5" style={{ color: 'var(--pump-text-dim)' }}>
              {s.l}
            </p>
          </div>
        ))}
      </div>
      {intervalCount > 0 && !intervalsOnly && (
        <p className="px-4 pb-4 -mt-2 text-xs tabular-nums text-center" style={{ color: 'var(--pump-purple)' }}>
          {intervalCount} {intervalCount === 1 ? 'interval' : 'intervals'} · {intervalTime}
        </p>
      )}
    </motion.button>
  );
}

// Empty State — first-run scene moment (mockup §06). Full-bleed beach scene
// (a calm "chill arrival" mood, distinct from sign-in's dramatic dumbbell
// scene) with a cyan caps eyebrow + Pacifico call. The whole card starts a
// workout so the first set is one tap away.
function EmptyState({ onStart }: { onStart: () => void }) {
  return (
    <motion.button
      type="button"
      onClick={onStart}
      className="relative block w-full overflow-hidden rounded-3xl text-left"
      style={{ aspectRatio: '3 / 4', boxShadow: '0 16px 48px -16px rgba(139,0,255,0.45)' }}
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: 0.5 }}
      whileTap={{ scale: 0.99 }}
    >
      <SceneImage src="/pump-scene-beach.jpg" />
      <div
        className="absolute inset-x-0 bottom-0 p-6 text-center"
        style={{ background: 'linear-gradient(180deg, transparent 0%, rgba(10,0,32,0.65) 100%)' }}
      >
        <p
          className="text-[11px] tracking-[0.35em] uppercase font-bold"
          style={{ color: 'rgba(0,255,238,0.95)', textShadow: '0 0 14px rgba(0,255,238,0.6)' }}
        >
          Ready when you are
        </p>
        <p
          className="text-white mt-1"
          style={{ fontFamily: 'var(--font-pacifico), cursive', fontSize: '34px', lineHeight: 1.1, textShadow: '0 0 16px rgba(255,0,128,0.6)' }}
        >
          Log your first set
        </p>
        <p className="text-white/70 text-sm mt-2">Tap to start — your plan is waiting above.</p>
      </div>
    </motion.button>
  );
}

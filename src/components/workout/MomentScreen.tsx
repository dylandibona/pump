'use client';

import { useEffect } from 'react';
import Image from 'next/image';
import { motion, useReducedMotion } from 'framer-motion';
import { playSampleSound } from '@/lib/sounds';

// Full-screen V3 moment (mockup §03). The loudest, rarest surface in the app:
// a full-bleed backdrop, an optional brushy wordmark, a Pacifico line, a big
// tabular headline with a cyan glow, and a small caption. Tap anywhere (or wait
// out the auto-dismiss) to return. Generalized from the PR reward so PRs,
// milestones, and plan-planted moments share one screen.
export interface MomentDescriptor {
  backdrop: string; // full-bleed image path
  wordmark?: string; // brushy wordmark image path, the hero when present
  wordmarkAlt?: string; // alt text for the wordmark image
  copy?: string; // Pacifico line; carries the moment when there is no wordmark
  headline?: string; // big tabular line, e.g. "170 × 8"
  sub?: string; // small caps caption, e.g. "up from 165 × 10"
  sound?: string; // sampled sound path, played once when the moment appears
  dismissLabel?: string; // accessible label for the tap-to-dismiss surface
}

interface MomentScreenProps {
  moment: MomentDescriptor;
  onDismiss: () => void;
}

export function MomentScreen({ moment, onDismiss }: MomentScreenProps) {
  const { backdrop, wordmark, wordmarkAlt = '', copy, headline, sub, sound, dismissLabel = 'Dismiss' } = moment;
  // Entrance motion is gated on prefers-reduced-motion (DESIGN.md §6): with it
  // on, elements fade in place with no scale or travel.
  const still = !!useReducedMotion();

  // Auto-dismiss if untouched so the moment never blocks what comes next.
  useEffect(() => {
    const id = window.setTimeout(onDismiss, 6000);
    return () => window.clearTimeout(id);
  }, [onDismiss]);

  // A moment's own sound plays once on show. Callers that already play their
  // feedback elsewhere (the PR explosion fires from GymWorkout) pass no sound.
  useEffect(() => {
    if (sound) playSampleSound(sound, 0.6);
  }, [sound]);

  return (
    <motion.div
      className="fixed inset-0 z-[60] overflow-hidden"
      style={{ background: '#0A0020' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      onClick={onDismiss}
      role="button"
      aria-label={dismissLabel}
    >
      {/* Backdrop fills the viewport; its dark center frames the text.
          Entrance: a single settle from 1.12 → 1 over 1.2s (refresh brief C5,
          transform-only), then still. Reduced motion: plain fade, no scale. */}
      <motion.div
        className="absolute inset-0"
        initial={still ? undefined : { scale: 1.12 }}
        animate={still ? undefined : { scale: 1 }}
        transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
      >
        <Image src={backdrop} alt="" fill priority draggable={false} className="object-cover select-none" />
      </motion.div>

      <div
        className="absolute inset-0 flex flex-col items-center justify-center text-center px-8"
        style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {/* Brushy wordmark, the hero headline when present. */}
        {wordmark && (
          <motion.div
            initial={still ? { opacity: 0 } : { opacity: 0, scale: 0.7, y: 10 }}
            animate={still ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            transition={still ? { duration: 0.2 } : { type: 'spring', stiffness: 260, damping: 18, delay: 0.05 }}
            style={{ filter: 'drop-shadow(0 8px 28px rgba(255,0,128,0.5)) drop-shadow(0 0 22px rgba(0,255,238,0.2))' }}
          >
            <Image src={wordmark} alt={wordmarkAlt} width={900} height={420} priority className="w-[64vw] max-w-[300px] h-auto" />
          </motion.div>
        )}

        {copy && (
          <motion.p
            className="text-white mt-4"
            style={{ fontFamily: 'var(--font-pacifico), cursive', fontSize: '40px', lineHeight: 1.05, textShadow: '0 0 22px rgba(255,0,128,0.65)' }}
            initial={still ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={still ? { opacity: 1 } : { opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
          >
            {copy}
          </motion.p>
        )}

        {headline && (
          <motion.p
            className="text-white tabular-nums font-display mt-2"
            style={{ fontSize: '60px', lineHeight: 1, textShadow: '0 0 16px rgba(0,255,238,0.6)' }}
            initial={still ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
            animate={still ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            transition={{ delay: 0.3 }}
          >
            {headline}
          </motion.p>
        )}

        {sub && (
          <motion.p
            className="text-[11px] tracking-[0.2em] uppercase mt-3 font-semibold"
            style={{ color: 'rgba(255,255,255,0.7)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.45 }}
          >
            {sub}
          </motion.p>
        )}

        <motion.button
          type="button"
          onClick={(e) => { e.stopPropagation(); onDismiss(); }}
          className="mt-10 rounded-full px-8 py-3 text-sm tracking-[0.2em] uppercase font-bold text-white"
          style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.25)', backdropFilter: 'blur(6px)' }}
          initial={still ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={still ? { opacity: 1 } : { opacity: 1, y: 0 }}
          transition={{ delay: 0.6 }}
          whileTap={{ scale: 0.96 }}
        >
          Keep going
        </motion.button>
      </div>
    </motion.div>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { MdOutlineBolt } from 'react-icons/md';

import {
  Alert,
  AlertTitle,
  AlertDescription,
} from '@/components/base-ui/alert';

export type LevelUpToastData = {
  level: number;
  levelTitle: string;
  totalExp?: number;
  previousLevel?: number;
  description?: string;
};

export type LevelUpToastProps = {
  level: number;
  levelTitle: string;
  open: boolean;
  onClose: () => void;
  totalExp?: number;
  previousLevel?: number;
  description?: string;
  /** ms before it hides itself */
  duration?: number;
};

const SEEN_LEVEL_STORAGE_PREFIX = 'go_learning_seen_level_v1_';

/**
 * Checks whether the student has achieved a new level (Level 2+) that hasn't
 * been shown yet, persists the seen level in localStorage, and returns toast data.
 */
export function consumeStudentLevelUp(params: {
  studentId?: number | string | null;
  expSummary?: {
    level?: number;
    levelTitle?: string;
    totalExp?: number;
  } | null;
  serverLevelUp?: {
    level: number;
    levelTitle: string;
    totalExp?: number;
    previousLevel?: number;
  } | null;
}): LevelUpToastData | null {
  if (typeof window === 'undefined') return null;

  const currentLevel = Number(
    params.serverLevelUp?.level ?? params.expSummary?.level ?? 1
  );
  const levelTitle =
    params.serverLevelUp?.levelTitle ??
    params.expSummary?.levelTitle ??
    'Learner';
  const totalExp =
    params.serverLevelUp?.totalExp ?? params.expSummary?.totalExp;

  const studentKey = params.studentId ? String(params.studentId) : 'default';
  const storageKey = `${SEEN_LEVEL_STORAGE_PREFIX}${studentKey}`;

  let seenLevel: number | null = null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw !== null) {
      const parsed = parseInt(raw, 10);
      if (!Number.isNaN(parsed) && parsed >= 1) {
        seenLevel = parsed;
      }
    }
  } catch {}

  // Level 1 is the starting rank for all students — record baseline without notifying
  if (!currentLevel || currentLevel <= 1) {
    if (seenLevel === null) {
      try {
        localStorage.setItem(storageKey, '1');
      } catch {}
    }
    return null;
  }

  // Server confirmed a newly achieved level for this student
  if (params.serverLevelUp && params.serverLevelUp.level >= 2) {
    if (seenLevel !== null && seenLevel >= currentLevel) {
      return null;
    }
    try {
      localStorage.setItem(storageKey, String(currentLevel));
    } catch {}
    const prev =
      params.serverLevelUp.previousLevel ??
      (seenLevel !== null && seenLevel < currentLevel
        ? seenLevel
        : currentLevel - 1);
    return {
      level: currentLevel,
      levelTitle,
      totalExp,
      previousLevel: prev,
    };
  }

  // Client-side progression fallback (e.g. seenLevel was 1 in browser, now level is 2)
  if (seenLevel !== null && currentLevel > seenLevel) {
    try {
      localStorage.setItem(storageKey, String(currentLevel));
    } catch {}
    return {
      level: currentLevel,
      levelTitle,
      totalExp,
      previousLevel: seenLevel,
    };
  }

  // Sync baseline when opening in a new browser where server already marked level as seen
  if (seenLevel === null) {
    try {
      localStorage.setItem(storageKey, String(currentLevel));
    } catch {}
  }

  return null;
}

/**
 * Play Games style level-up achievement pop-up matching BadgeToast:
 * drops in from the top with a spring bounce, pops the golden level shield,
 * counts up total EXP, and slides back up automatically.
 */
const LevelUpToast = ({
  level,
  levelTitle,
  open,
  onClose,
  totalExp,
  previousLevel,
  description,
  duration = 4500,
}: LevelUpToastProps) => {
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);
  const [count, setCount] = useState(0);

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Step 1: mount / unmount container
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), 350);
    return () => clearTimeout(t);
  }, [open]);

  // Step 2: trigger drop-in bounce animation once mounted
  useEffect(() => {
    if (!open || !mounted) return;
    setShown(false);
    let raf1 = 0;
    let raf2 = 0;
    const timer = setTimeout(() => {
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setShown(true));
      });
    }, 20);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [open, mounted, level]);

  // Auto-dismiss timer
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => onCloseRef.current(), duration);
    return () => clearTimeout(t);
  }, [open, duration, level]);

  // EXP count-up animation matching BadgeToast
  useEffect(() => {
    if (!shown || !totalExp) {
      setCount(0);
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setCount(totalExp);
      return;
    }
    let raf = 0;
    const start = performance.now() + 350;
    const dur = 850;
    const tick = (now: number) => {
      const t = Math.min(Math.max((now - start) / dur, 0), 1);
      setCount(Math.round(totalExp * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shown, totalExp, level]);

  if (!mounted) return null;

  const resolvedDescription =
    description ??
    (previousLevel && previousLevel < level
      ? `Advanced from Lv.${previousLevel} to Lv.${level}! Keep going!`
      : `New rank unlocked in Student Progress!`);

  return (
    <div
      style={{ zIndex: 9999 }}
      className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4"
    >
      <Alert
        role="status"
        aria-live="polite"
        onClick={() => onCloseRef.current()}
        className={`pointer-events-auto flex w-full max-w-md cursor-pointer items-center justify-between gap-3.5 rounded-2xl border-amber-400/45 bg-neutral-900 p-3 pr-4 text-white shadow-2xl ring-1 ring-amber-400/20 motion-reduce:transition-none ${
          shown
            ? 'translate-y-0 scale-100 opacity-100 transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)]'
            : '-translate-y-24 scale-90 opacity-0 transition-all duration-300 ease-in'
        }`}
      >
        {/* Golden Level-Up Shield Emblem */}
        <div
          className={`relative flex h-[72px] w-[72px] shrink-0 items-center justify-center transition-transform duration-500 delay-150 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none ${
            shown ? 'scale-100 rotate-0' : 'scale-0 -rotate-12'
          }`}
        >
          <div className="absolute inset-1 rounded-2xl bg-amber-400/25 blur-md" />
          <div className="relative flex h-16 w-16 flex-col items-center justify-center rounded-2xl border-2 border-amber-200/90 bg-linear-to-br from-amber-300 via-amber-500 to-orange-600 text-slate-950 shadow-lg">
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="h-4 w-4 text-slate-950 drop-shadow-2xs"
              aria-hidden="true"
            >
              <path d="M12 2l2.6 5.3 5.9.85-4.25 4.15 1 5.85L12 15.4l-5.25 2.75 1-5.85L3.5 8.15l5.9-.85L12 2z" />
            </svg>
            <span className="mt-0.5 font-heading text-[15px] font-black leading-none tracking-tight text-slate-950">
              Lv.{level}
            </span>
          </div>
        </div>

        {/* Title & Rank Description */}
        <div className="flex min-w-0 flex-1 flex-col justify-center leading-4">
          <span className="mb-1 inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-400">
            Level Up Achieved!
          </span>
          <AlertTitle className="truncate text-white">
            Level {level} · {levelTitle}
          </AlertTitle>
          <AlertDescription className="leading-4 text-white/75">
            {resolvedDescription}
          </AlertDescription>
        </div>

        {/* Total EXP Pill */}
        {totalExp ? (
          <div className="flex shrink-0 items-center gap-0.5 rounded-full bg-amber-400/15 px-2.5 py-1 text-xs font-bold text-amber-400 tabular-nums border border-amber-400/25">
            <MdOutlineBolt className="size-3.5" />
            {count.toLocaleString()} EXP
          </div>
        ) : (
          <div className="flex shrink-0 items-center gap-0.5 rounded-full bg-amber-400/15 px-2.5 py-1 text-xs font-bold text-amber-400 border border-amber-400/25">
            Lv.{level}
          </div>
        )}
      </Alert>
    </div>
  );
};

export default LevelUpToast;

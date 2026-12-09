"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Link from "next/link";
import { QUIZ_RACE_CARS, type QuizRaceCarAsset } from "./quizRaceCars";
import type { LiveGameParticipantProp, LiveGameSessionConfigProp } from "./PaloseboRaceGame";

export interface QuizRaceQuestion {
  id: string;
  q: string;
  a: string;
}

export interface QuizRacePlayer {
  id: string;
  participantId?: number;
  name: string;
  car: QuizRaceCarAsset;
  score: number;
}

interface AttendanceSectionOption {
  id: number;
  className: string;
  sectionName: string;
  label: string;
}

interface AttendanceStudentItem {
  id: number;
  name: string;
  studentNumber?: string;
  avatarSeed?: string;
  isPresent: boolean;
}

type CarAssignmentMode = "sequential" | "random" | "manual";
type GameStage = "setup" | "question" | "scoring";

function getLocalTodayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getStudentLastName(fullName: string): string {
  const trimmed = String(fullName || "").trim();
  if (!trimmed) return "Student";
  const commaIdx = trimmed.indexOf(",");
  if (commaIdx > 0) {
    return trimmed.slice(0, commaIdx).trim();
  }
  const parts = trimmed.split(/\s+/).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : parts[0] || "Student";
}

class RaceSoundEffects {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureCtx(): AudioContext | null {
    if (!this.enabled || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => { });
    }
    return this.ctx;
  }

  playCorrect() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.18, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.2);
    });
  }

  playWrong() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.28);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playVictory() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [
      { f: 523.25, d: 0.12 },
      { f: 659.25, d: 0.12 },
      { f: 783.99, d: 0.12 },
      { f: 1046.5, d: 0.55 },
    ];
    let offset = 0;
    notes.forEach(({ f, d }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, now + offset);
      gain.gain.setValueAtTime(0.24, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + d);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + d);
      offset += d * 0.85;
    });
  }
}

function ConfettiOverlay() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", onResize);

    const colors = ["#ef4444", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4"];
    const particles = Array.from({ length: 85 }).map(() => ({
      x: Math.random() * width,
      y: Math.random() * height - height,
      size: Math.random() * 8 + 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      speedY: Math.random() * 3 + 2,
      speedX: Math.random() * 3.5 - 1.75,
      rotation: Math.random() * 360,
      rotSpeed: Math.random() * 6 - 3,
    }));

    let animId = 0;
    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        p.y += p.speedY;
        p.x += p.speedX;
        p.rotation += p.rotSpeed;
        if (p.y > height) {
          p.y = -20;
          p.x = Math.random() * width;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rotation * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
      }
      animId = requestAnimationFrame(render);
    };
    render();

    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(animId);
    };
  }, []);

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-[120]" />;
}

interface QuizRaceGameProps {
  onClose?: () => void;
  initialQuestions?: Array<{ id?: string; question: string; answer: string }>;
  initialGoal?: number;
  gameSessionConfig?: LiveGameSessionConfigProp;
  onGameFinished?: (gameId: number) => void;
}

export default function QuizRaceGame({
  onClose,
  initialQuestions,
  initialGoal = 5,
  gameSessionConfig,
  onGameFinished,
}: QuizRaceGameProps) {
  const sfxRef = useRef<RaceSoundEffects | null>(null);
  const getSfx = useCallback(() => {
    if (!sfxRef.current) {
      sfxRef.current = new RaceSoundEffects();
    }
    return sfxRef.current;
  }, []);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    getSfx().enabled = next;
  };

  // --- Setup State ---
  const [stage, setStage] = useState<GameStage>("setup");

  const initialParticipants = useMemo<LiveGameParticipantProp[]>(
    () => gameSessionConfig?.participants ?? [],
    [gameSessionConfig?.participants]
  );

  // Attendance-based Students Roster (same as Palosebo & Tug of War)
  const [attendanceSections, setAttendanceSections] = useState<AttendanceSectionOption[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<number>(
    gameSessionConfig?.classId ?? 0
  );
  const [selectedSectionLabel, setSelectedSectionLabel] = useState<string>(
    gameSessionConfig?.sectionLabel ?? ""
  );
  const [attendanceStudents, setAttendanceStudents] = useState<AttendanceStudentItem[]>(() =>
    initialParticipants.map((p) => ({
      id: p.id,
      name: p.name,
      studentNumber: p.studentNumber,
      avatarSeed: p.avatarSeed,
      isPresent: true,
    }))
  );
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<number>>(
    () => new Set(initialParticipants.map((p) => p.id))
  );
  const [isLoadingAttendance, setIsLoadingAttendance] = useState<boolean>(false);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);
  const [attendanceTotalCount, setAttendanceTotalCount] = useState<number>(0);

  const loadAttendanceRoster = useCallback(
    async (overrideClassId?: number) => {
      setIsLoadingAttendance(true);
      setAttendanceError(null);
      try {
        const params = new URLSearchParams();
        params.set("date", getLocalTodayDateString());
        if (overrideClassId && overrideClassId > 0) {
          params.set("classId", String(overrideClassId));
        } else if (gameSessionConfig?.classId && gameSessionConfig.classId > 0) {
          params.set("preferredClassId", String(gameSessionConfig.classId));
        } else {
          try {
            const pref = localStorage.getItem("teacher_current_section_id");
            if (pref && Number(pref) > 0) params.set("preferredClassId", pref);
          } catch {
            // ignore
          }
        }
        if (gameSessionConfig?.setId) params.set("setId", gameSessionConfig.setId);
        if (gameSessionConfig?.gameId) params.set("gameId", String(gameSessionConfig.gameId));

        const res = await fetch(`/api/teacher/live-games/roster?${params.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          setAttendanceError(data.error || "Unable to load today's attendance.");
          return;
        }

        const sections: AttendanceSectionOption[] = Array.isArray(data.sections)
          ? data.sections
          : [];
        const resolvedId = Number(data.selectedClassId ?? 0);
        const matchedSection = sections.find((s) => s.id === resolvedId);

        setAttendanceSections(sections);
        setSelectedClassId(resolvedId);
        if (matchedSection?.label || data.selectedSection?.label) {
          setSelectedSectionLabel(
            String(matchedSection?.label || data.selectedSection?.label || "")
          );
        }

        const allRows: Array<{
          id: number;
          name: string;
          studentNumber?: string;
          avatarSeed?: string;
          isPresent?: boolean;
        }> = Array.isArray(data.students) ? data.students : [];
        setAttendanceTotalCount(allRows.length);

        const presentRows: AttendanceStudentItem[] = allRows
          .filter((s) => Boolean(s.isPresent))
          .map((s) => ({
            id: Number(s.id),
            name: String(s.name || "Student"),
            studentNumber: s.studentNumber,
            avatarSeed: s.avatarSeed,
            isPresent: true,
          }));

        setAttendanceStudents(presentRows);
        setSelectedStudentIds(new Set(presentRows.map((s) => s.id)));
      } catch {
        setAttendanceError("Network error while loading today's attendance.");
      } finally {
        setIsLoadingAttendance(false);
      }
    },
    [gameSessionConfig?.classId, gameSessionConfig?.gameId, gameSessionConfig?.setId]
  );

  useEffect(() => {
    if (initialParticipants.length === 0) {
      void loadAttendanceRoster();
    }
  }, [initialParticipants.length, loadAttendanceRoster]);

  const [questions, setQuestions] = useState<QuizRaceQuestion[]>(() => {
    if (initialQuestions && initialQuestions.length > 0) {
      return initialQuestions.map((item, idx) => ({
        id: item.id || `q-init-${idx}-${Date.now()}`,
        q: item.question,
        a: item.answer,
      }));
    }
    return [];
  });

  // Settings
  const [goalScore, setGoalScore] = useState<number>(Math.max(1, Math.min(20, initialGoal)));
  const [carAssignmentMode, setCarAssignmentMode] = useState<CarAssignmentMode>("sequential");
  const [manualCarMap, setManualCarMap] = useState<Record<number, string>>({});
  const [autoNextOnCorrect, setAutoNextOnCorrect] = useState<boolean>(true);

  // --- Active Game State ---
  const [players, setPlayers] = useState<QuizRacePlayer[]>([]);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState<number>(0);
  const [answerRevealed, setAnswerRevealed] = useState<boolean>(false);
  const [winnerPlayer, setWinnerPlayer] = useState<QuizRacePlayer | null>(null);
  const [autoNextPending, setAutoNextPending] = useState<boolean>(false);

  const autoNextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncedFinishRef = useRef<boolean>(false);

  const clearAutoNextTimer = useCallback(() => {
    if (autoNextTimerRef.current) {
      clearTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
    setAutoNextPending(false);
  }, []);

  useEffect(() => {
    return () => {
      clearAutoNextTimer();
    };
  }, [clearAutoNextTimer]);

  // Selected students from Attendance
  const activeRosterStudents = useMemo(
    () => attendanceStudents.filter((s) => selectedStudentIds.has(s.id)),
    [attendanceStudents, selectedStudentIds]
  );

  // Preview car assignments in Setup
  const getAssignedCarForStudent = useCallback(
    (studentId: number, idx: number, shuffledCars?: QuizRaceCarAsset[]): QuizRaceCarAsset => {
      if (carAssignmentMode === "manual") {
        const chosenId = manualCarMap[studentId];
        const found = QUIZ_RACE_CARS.find((c) => c.id === chosenId);
        if (found) return found;
      }
      if (carAssignmentMode === "random" && shuffledCars && shuffledCars.length > 0) {
        return shuffledCars[idx % shuffledCars.length];
      }
      return QUIZ_RACE_CARS[idx % QUIZ_RACE_CARS.length];
    },
    [carAssignmentMode, manualCarMap]
  );

  // --- Setup Handlers ---
  const handleToggleStudent = (studentId: number) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const handleToggleAllPresent = () => {
    const allSelected =
      attendanceStudents.length > 0 &&
      attendanceStudents.every((s) => selectedStudentIds.has(s.id));
    if (allSelected) {
      setSelectedStudentIds(new Set());
    } else {
      setSelectedStudentIds(new Set(attendanceStudents.map((s) => s.id)));
    }
  };

  const handleDeleteQuestion = (id: string) => {
    setQuestions((prev) => prev.filter((item) => item.id !== id));
  };

  // --- Start / Reset Race ---
  const handleStartRace = () => {
    if (activeRosterStudents.length === 0 || questions.length === 0) return;

    clearAutoNextTimer();
    syncedFinishRef.current = false;

    const shuffledCars =
      carAssignmentMode === "random"
        ? [...QUIZ_RACE_CARS].sort(() => Math.random() - 0.5)
        : undefined;

    const initialPlayers: QuizRacePlayer[] = activeRosterStudents.map((student, idx) => ({
      id: `player-${student.id}`,
      participantId: student.id,
      name: getStudentLastName(student.name),
      car: getAssignedCarForStudent(student.id, idx, shuffledCars),
      score: 0,
    }));

    setPlayers(initialPlayers);
    setCurrentQuestionIdx(0);
    setAnswerRevealed(false);
    setWinnerPlayer(null);
    setStage("question");
  };

  const handleBackToSetup = () => {
    clearAutoNextTimer();
    setWinnerPlayer(null);
    setAnswerRevealed(false);
    setStage("setup");
  };

  const goToNextQuestion = useCallback(() => {
    clearAutoNextTimer();
    setAnswerRevealed(false);
    setCurrentQuestionIdx((prev) => (questions.length > 0 ? (prev + 1) % questions.length : 0));
    setStage("question");
  }, [clearAutoNextTimer, questions.length]);

  const syncWinnerScoresToServer = useCallback(
    async (finalPlayers: QuizRacePlayer[]) => {
      if (syncedFinishRef.current) return;
      const linkedScores = finalPlayers
        .filter((p) => typeof p.participantId === "number" && p.participantId > 0)
        .map((p) => ({
          studentId: p.participantId as number,
          score: p.score,
        }));

      const effectiveClassId = selectedClassId || gameSessionConfig?.classId;
      if (linkedScores.length === 0 || (!gameSessionConfig?.gameId && !effectiveClassId)) {
        return;
      }

      syncedFinishRef.current = true;
      try {
        const res = await fetch("/api/teacher/live-games/finish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            gameId: gameSessionConfig?.gameId,
            classId: effectiveClassId,
            setId: gameSessionConfig?.setId,
            setTitle: gameSessionConfig?.setTitle || "Quiz Race Game",
            gameType: "race",
            participationMode: "individual",
            maxPoints: goalScore,
            scores: linkedScores,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const resolvedId = Number(data?.gameId || gameSessionConfig?.gameId || 0);
          if (resolvedId > 0) {
            onGameFinished?.(resolvedId);
          }
        }
      } catch {
        // Non-blocking grade sync
      }
    },
    [gameSessionConfig, goalScore, onGameFinished, selectedClassId]
  );

  // --- Scoring Action (Tap car to advance) ---
  const handleTapCar = (playerId: string) => {
    if (winnerPlayer || autoNextPending) return;

    getSfx().playCorrect();

    let winningPlayer: QuizRacePlayer | null = null;
    const nextPlayers = players.map((p) => {
      if (p.id !== playerId) return p;
      const nextScore = Math.min(goalScore, p.score + 1);
      const updated = { ...p, score: nextScore };
      if (nextScore >= goalScore) {
        winningPlayer = updated;
      }
      return updated;
    });

    setPlayers(nextPlayers);

    if (winningPlayer) {
      clearAutoNextTimer();
      setWinnerPlayer(winningPlayer);
      getSfx().playVictory();
      void syncWinnerScoresToServer(nextPlayers);
      return;
    }

    if (autoNextOnCorrect) {
      clearAutoNextTimer();
      setAutoNextPending(true);
      autoNextTimerRef.current = setTimeout(() => {
        goToNextQuestion();
      }, 2000);
    }
  };

  const currentQuestion = questions[currentQuestionIdx] || { id: "empty", q: "", a: "" };
  const canStartRace = activeRosterStudents.length > 0 && questions.length > 0;

  const activeSectionOption =
    attendanceSections.find((s) => s.id === selectedClassId) ?? null;
  const attendanceSheetHref = activeSectionOption
    ? `/grades?class=${encodeURIComponent(activeSectionOption.className)}&section=${encodeURIComponent(String(activeSectionOption.id))}`
    : "/classes";

  return (
    <div className="fixed inset-0 z-[100] flex flex-col overflow-hidden bg-slate-950 text-slate-100 font-sans">
      {winnerPlayer && <ConfettiOverlay />}

      {/* Persistent Top Header */}
      <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-slate-900/95 px-4 sm:px-6 py-3 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-xl shadow-md">
            🏎️
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
              Quiz Race Game
            </h1>
            <p className="text-[11px] font-semibold text-slate-400">
              {stage === "setup"
                ? "Setup · Individual Car Race"
                : stage === "question"
                  ? `Page 1 · Question ${currentQuestionIdx + 1} of ${questions.length}`
                  : `Page 2 · Scoring & Race Track (Goal: ${goalScore})`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleSound}
            title={soundEnabled ? "Mute sound" : "Enable sound"}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-sm transition hover:bg-white/10 cursor-pointer"
          >
            {soundEnabled ? "🔊" : "🔇"}
          </button>

          {stage !== "setup" && (
            <button
              type="button"
              onClick={handleBackToSetup}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 cursor-pointer"
            >
              <span>← Back to setup</span>
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={() => {
                clearAutoNextTimer();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20 cursor-pointer"
            >
              <span>✕</span>
              <span className="hidden sm:inline">Exit to My Sets</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 p-4 sm:p-6">
        {/* ===================================================================== */}
        {/* SETUP STAGE                                                           */}
        {/* ===================================================================== */}
        {stage === "setup" && (
          <div className="mx-auto max-w-6xl space-y-6">
            {/* Setup Title & Start Button */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-2xl border border-white/10 bg-slate-900/90 p-5 shadow-xl">
              <div>
                <span className="inline-flex items-center rounded-full bg-indigo-500/20 border border-indigo-400/30 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                  Race Setup
                </span>
                <h2 className="mt-1.5 text-2xl font-extrabold text-white">
                  Prepare Students &amp; Questions
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                  Each student gets their own car, lane, and individual score.
                </p>
              </div>

              <button
                type="button"
                disabled={!canStartRace}
                onClick={handleStartRace}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 disabled:cursor-not-allowed px-7 py-3.5 text-sm font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 transition cursor-pointer"
              >
                <span>Start Race →</span>
              </button>
            </div>

            {!canStartRace && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-200">
                {activeRosterStudents.length === 0
                  ? "Select at least 1 present student from Attendance to start the race."
                  : "No questions loaded. Add questions to your Question Set before starting the race."}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: 1. Students (Present in Attendance) + Race Settings */}
              <div className="lg:col-span-5 space-y-6">
                {/* 1. Students Card */}
                <section className="rounded-2xl border border-white/10 bg-white text-slate-900 p-5 shadow-xl space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-extrabold text-slate-900">1. Students</h3>
                      <p className="text-xs text-slate-500">
                        Present in today&apos;s Attendance{selectedSectionLabel ? ` · ${selectedSectionLabel}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">
                        {activeRosterStudents.length}{" "}
                        {activeRosterStudents.length === 1 ? "player" : "players"}
                      </span>
                      <button
                        type="button"
                        disabled={isLoadingAttendance}
                        onClick={() => void loadAttendanceRoster(selectedClassId || undefined)}
                        title="Refresh today's attendance"
                        className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 transition cursor-pointer disabled:opacity-50"
                      >
                        {isLoadingAttendance ? "..." : "↻ Refresh"}
                      </button>
                    </div>
                  </div>

                  {/* Section Switcher when loaded from Attendance */}
                  {attendanceSections.length > 0 && (
                    <div>
                      <label
                        htmlFor="quiz-race-section-select"
                        className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1"
                      >
                        Class / Section
                      </label>
                      <select
                        id="quiz-race-section-select"
                        value={selectedClassId || ""}
                        disabled={isLoadingAttendance}
                        onChange={(e) => {
                          const nextId = Number(e.target.value);
                          setSelectedClassId(nextId);
                          void loadAttendanceRoster(nextId);
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500 cursor-pointer disabled:opacity-60"
                      >
                        {attendanceSections.map((sec) => (
                          <option key={sec.id} value={sec.id}>
                            {sec.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {attendanceError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                      {attendanceError}
                    </div>
                  )}

                  {isLoadingAttendance ? (
                    <div className="py-8 text-center space-y-2">
                      <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                      <p className="text-xs font-medium text-slate-500">
                        Checking today&apos;s attendance...
                      </p>
                    </div>
                  ) : attendanceStudents.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-7 text-center space-y-2">
                      <p className="text-xs font-bold text-slate-700">
                        No students marked present today
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {attendanceTotalCount > 0
                          ? `Present in class today: 0 of ${attendanceTotalCount}. Mark attendance first.`
                          : "Add present students from the Set Editor or mark today's attendance."}
                      </p>
                      <Link
                        href={attendanceSheetHref}
                        className="inline-block rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700 transition"
                      >
                        Open Attendance Sheet
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs px-1">
                        <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={
                              attendanceStudents.length > 0 &&
                              attendanceStudents.every((s) => selectedStudentIds.has(s.id))
                            }
                            onChange={handleToggleAllPresent}
                            className="h-4 w-4 rounded accent-indigo-600 cursor-pointer"
                          />
                          <span>Select all present ({attendanceStudents.length})</span>
                        </label>
                      </div>

                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {attendanceStudents.map((student) => {
                          const isChecked = selectedStudentIds.has(student.id);
                          const activeIdx = activeRosterStudents.findIndex(
                            (s) => s.id === student.id
                          );
                          const assignedCar =
                            activeIdx >= 0
                              ? getAssignedCarForStudent(student.id, activeIdx)
                              : QUIZ_RACE_CARS[0];

                          return (
                            <div
                              key={student.id}
                              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition ${isChecked
                                ? "border-slate-200 bg-slate-50"
                                : "border-slate-100 bg-slate-50/40 opacity-60"
                                }`}
                            >
                              <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleStudent(student.id)}
                                  className="h-4 w-4 shrink-0 rounded accent-indigo-600 cursor-pointer"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <p
                                      className="truncate text-xs font-bold text-slate-800"
                                      title={student.name}
                                    >
                                      {getStudentLastName(student.name)}
                                    </p>
                                    <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                      Present
                                    </span>
                                  </div>
                                  {isChecked && carAssignmentMode === "manual" ? (
                                    <select
                                      value={assignedCar.id}
                                      onChange={(e) =>
                                        setManualCarMap((prev) => ({
                                          ...prev,
                                          [student.id]: e.target.value,
                                        }))
                                      }
                                      className="mt-1 w-full rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 outline-none focus:border-indigo-500"
                                    >
                                      {QUIZ_RACE_CARS.map((car, cIdx) => (
                                        <option key={car.id} value={car.id}>
                                          Car {cIdx + 1}: {car.name}
                                        </option>
                                      ))}
                                    </select>
                                  ) : isChecked ? (
                                    <p className="text-[10px] font-medium text-slate-500 truncate">
                                      {carAssignmentMode === "random"
                                        ? "Assigned randomly on start"
                                        : assignedCar.name}
                                    </p>
                                  ) : null}
                                </div>
                              </label>

                              {isChecked && (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                  src={assignedCar.imageUrl}
                                  alt={assignedCar.name}
                                  className="h-7 w-14 shrink-0 object-contain"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>

                {/* Race Settings Card */}
                <section className="rounded-2xl border border-white/10 bg-white text-slate-900 p-5 shadow-xl space-y-4">
                  <h3 className="text-base font-extrabold text-slate-900">Race Settings</h3>

                  {/* Goal Score */}
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <label htmlFor="goal-score-input" className="text-xs font-bold text-slate-800 block">
                        Goal (Points to win)
                      </label>
                      <span className="text-[11px] text-slate-500">
                        Steps required to cross the finish line
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setGoalScore((g) => Math.max(1, g - 1))}
                        className="h-8 w-8 rounded-lg border border-slate-200 bg-slate-50 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        -
                      </button>
                      <input
                        id="goal-score-input"
                        type="number"
                        min={1}
                        max={20}
                        value={goalScore}
                        onChange={(e) =>
                          setGoalScore(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                        }
                        className="w-14 rounded-lg border border-slate-200 bg-white py-1 text-center text-sm font-extrabold text-slate-900 outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => setGoalScore((g) => Math.min(20, g + 1))}
                        className="h-8 w-8 rounded-lg border border-slate-200 bg-slate-50 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Car Assignment Setting */}
                  <div>
                    <label
                      htmlFor="car-assignment-select"
                      className="text-xs font-bold text-slate-800 block mb-1"
                    >
                      Car assignment
                    </label>
                    <select
                      id="car-assignment-select"
                      value={carAssignmentMode}
                      onChange={(e) => setCarAssignmentMode(e.target.value as CarAssignmentMode)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500 cursor-pointer"
                    >
                      <option value="sequential">Sequential (Car 1 to 10 in order)</option>
                      <option value="random">Random (Shuffle cars on start)</option>
                      <option value="manual">Manual (Choose car per student)</option>
                    </select>
                  </div>

                  {/* Toggles */}
                  <div className="space-y-2.5 pt-1 border-t border-slate-100">
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <span className="text-xs font-bold text-slate-800 block">
                          Auto-next after tapping car
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Advance to next question after ~2 seconds
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={autoNextOnCorrect}
                        onChange={(e) => setAutoNextOnCorrect(e.target.checked)}
                        className="h-4 w-4 accent-indigo-600 cursor-pointer"
                      />
                    </label>
                  </div>
                </section>
              </div>

              {/* Right Column: Question List Card */}
              <div className="lg:col-span-7">
                <section className="rounded-2xl border border-white/10 bg-white text-slate-900 p-5 sm:p-6 shadow-xl space-y-4">
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <h3 className="text-base font-extrabold text-slate-900">Question List</h3>
                      <p className="text-xs text-slate-500">
                        Questions loaded from your selected question set.
                      </p>
                    </div>
                    <span className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-extrabold text-indigo-700">
                      {questions.length} {questions.length === 1 ? "question" : "questions"}
                    </span>
                  </div>

                  {questions.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-10 px-4 text-center text-xs font-semibold text-slate-500">
                      No questions in this set yet. Add questions in the Question Set Editor before launching the race.
                    </div>
                  ) : (
                    <ol className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                      {questions.map((item, idx) => (
                        <li
                          key={item.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-xs font-extrabold text-indigo-700">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 break-words">{item.q}</p>
                              <p className="mt-0.5 inline-block rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
                                Answer: {item.a}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuestion(item.id)}
                            aria-label={`Delete question ${idx + 1}`}
                            className="shrink-0 rounded-lg px-2 py-1 text-sm font-bold text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                          >
                            ✕
                          </button>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* PAGE 1 – QUESTION PAGE                                                */}
        {/* ===================================================================== */}
        {stage === "question" && (
          <div className="mx-auto flex min-h-[calc(100vh-140px)] max-w-4xl flex-col items-center justify-center">
            <div className="w-full rounded-3xl border border-white/10 bg-white text-slate-900 p-6 sm:p-12 shadow-2xl text-center space-y-8">
              <div className="inline-flex items-center gap-2 rounded-full bg-indigo-100 px-4 py-1.5 text-sm font-extrabold text-indigo-700">
                <span>Question {currentQuestionIdx + 1}</span>
                <span className="text-indigo-400">of {questions.length}</span>
              </div>

              <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight text-slate-900 leading-snug break-words">
                {currentQuestion.q}
              </h2>

              {answerRevealed && (
                <div className="mx-auto max-w-xl rounded-2xl border-2 border-emerald-300 bg-emerald-50 px-6 py-4">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                    Answer
                  </p>
                  <p className="mt-1 text-xl sm:text-2xl font-black text-emerald-900">
                    {currentQuestion.a}
                  </p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => setAnswerRevealed((prev) => !prev)}
                  className="w-full sm:w-auto rounded-2xl border-2 border-slate-200 bg-slate-50 hover:bg-slate-100 px-7 py-3.5 text-sm font-extrabold text-slate-800 transition cursor-pointer"
                >
                  {answerRevealed ? "Hide answer" : "Show answer"}
                </button>

                <button
                  type="button"
                  onClick={() => setStage("scoring")}
                  className="w-full sm:w-auto rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-8 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-indigo-600/25 transition cursor-pointer"
                >
                  Go to scoring →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* PAGE 2 – SCORING PAGE (Tap a car to move forward)                     */}
        {/* ===================================================================== */}
        {stage === "scoring" && (
          <div className="mx-auto max-w-6xl space-y-5">
            {/* Winner Banner */}
            {winnerPlayer && (
              <div className="rounded-2xl border-2 border-amber-400 bg-gradient-to-r from-amber-500/20 via-yellow-500/20 to-amber-500/20 px-6 py-5 text-center shadow-xl">
                <p className="text-2xl sm:text-3xl font-black text-amber-200">
                  🏆 {winnerPlayer.name} wins the race! 🏁
                </p>
              </div>
            )}

            {/* Auto-next status banner */}
            {autoNextPending && !winnerPlayer && (
              <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-center text-xs font-bold text-emerald-200">
                ✔ Point awarded! Moving to the next question in 2 seconds...
              </div>
            )}

            {/* Race Track */}
            <section className="rounded-3xl border border-slate-700 bg-slate-900 p-4 sm:p-6 shadow-2xl overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-white">
                    Race Track · Tap a car to score (+1)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Question {currentQuestionIdx + 1}: {currentQuestion.q}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-amber-500/20 border border-amber-400/30 px-3 py-1.5 text-xs font-extrabold text-amber-300">
                    Goal: {goalScore}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearAutoNextTimer();
                      setStage("question");
                    }}
                    className="rounded-xl border border-white/15 bg-white/10 hover:bg-white/20 px-3.5 py-2 text-xs font-extrabold text-white transition cursor-pointer"
                  >
                    ← Back to question
                  </button>
                  <button
                    type="button"
                    onClick={goToNextQuestion}
                    className="rounded-xl bg-indigo-500 hover:bg-indigo-400 px-3.5 py-2 text-xs font-extrabold text-white transition cursor-pointer"
                  >
                    Next question →
                  </button>
                </div>
              </div>

              {/* Track Container with Checkered Finish Line on the Right */}
              <div className="relative rounded-2xl border border-slate-700 bg-slate-950 p-2 sm:p-3 overflow-hidden">
                {/* Checkered Finish Line Strip on the Right */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-2 bottom-2 right-6 sm:right-8 w-5 z-10 border-x border-slate-600"
                  style={{
                    backgroundImage:
                      "repeating-conic-gradient(#ffffff 0% 25%, #0f172a 0% 50%)",
                    backgroundSize: "12px 12px",
                  }}
                />

                <div className="space-y-2">
                  {players.map((player) => {
                    const pct = Math.min(100, Math.max(0, (player.score / goalScore) * 100));
                    const isWinner = winnerPlayer?.id === player.id;
                    const tapDisabled = Boolean(winnerPlayer) || autoNextPending;

                    return (
                      <div
                        key={player.id}
                        className={`relative flex items-center h-16 sm:h-20 rounded-xl px-3 sm:px-4 overflow-hidden ${
                          isWinner ? "ring-2 ring-amber-400" : ""
                        }`}
                        style={{
                          backgroundImage: "url('/images/quiz-race/road_lane.png')",
                          backgroundRepeat: "repeat-x",
                          backgroundSize: "auto 100%",
                          backgroundPosition: "center",
                        }}
                      >
                        {/* Student Last Name + Progress Chip on Lane */}
                        <div className="relative z-20 w-32 sm:w-40 shrink-0 pr-2 flex items-center gap-1.5">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950/90 border border-white/20 px-2.5 py-1 text-xs font-extrabold text-white max-w-full truncate shadow-md"
                            title={player.name}
                          >
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: player.car.color }}
                            />
                            <span className="truncate">{player.name}</span>
                          </span>
                          <span className="shrink-0 rounded-md bg-slate-950/90 border border-white/20 px-2 py-0.5 text-[11px] font-extrabold text-amber-300 tabular-nums shadow-md">
                            {player.score}/{goalScore}
                          </span>
                        </div>

                        {/* Car Runway ending at the Checkered Finish Line */}
                        <div className="relative flex-1 h-full mr-8 sm:mr-10 flex items-center">
                          {/* Tappable Moving Car */}
                          <button
                            type="button"
                            disabled={tapDisabled}
                            onClick={() => handleTapCar(player.id)}
                            aria-label={`Tap ${player.name}'s car to move forward`}
                            title={
                              tapDisabled
                                ? `${player.name} (${player.score}/${goalScore})`
                                : `Tap ${player.name}'s car to move forward (+1)`
                            }
                            className={`relative z-20 transition-all duration-700 ease-out will-change-transform focus:outline-none ${
                              tapDisabled
                                ? "cursor-not-allowed"
                                : "cursor-pointer hover:scale-110 active:scale-95"
                            }`}
                            style={{
                              position: "absolute",
                              left: `${pct}%`,
                              transform: `translateX(-${pct}%)`,
                            }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={player.car.imageUrl}
                              alt={`${player.name}'s car`}
                              className="h-9 sm:h-11 w-auto max-w-[96px] sm:max-w-[120px] object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.65)]"
                            />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

import React from "react";
import type { DashboardResponse } from "../api/api";
import { MasteryGrid } from "./MasteryGrid";
import { PracticeCalendar } from "./PracticeCalendar";

interface DashboardProps {
  data: DashboardResponse;
  onStartSession: () => void;
  onLivePractice: () => void;
  onFreePractice: () => void;
  onRecalibrate: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  data,
  onStartSession,
  onLivePractice,
  onFreePractice,
  onRecalibrate,
}) => {
  const { today, streak, total_xp, boss_ipa } = data;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 p-5 text-white shadow-lg shadow-orange-200/50">
          <div className="text-4xl font-black tabular-nums">{streak}</div>
          <div className="text-sm font-medium opacity-90 mt-0.5">day streak</div>
          <div className="absolute -right-4 -bottom-4 text-6xl opacity-20">🔥</div>
        </div>
        <div className="rounded-2xl bg-slate-900 p-5 text-white shadow-lg">
          <div className="text-4xl font-black tabular-nums">{total_xp}</div>
          <div className="text-sm font-medium text-slate-400 mt-0.5">total XP</div>
        </div>
        <div className="rounded-2xl bg-slate-50 border border-slate-100 p-5">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Today
          </div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {today.reps} reps
          </div>
          <div className="text-sm text-slate-500 mt-0.5">
            {today.xp} XP · {today.vowels_touched} vowels
          </div>
          <div
            className={`mt-2 text-xs font-medium ${today.session_completed ? "text-emerald-600" : "text-amber-600"}`}
          >
            {today.session_completed ? "✓ Session complete" : "Session not finished"}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-amber-100 bg-gradient-to-r from-amber-50 to-orange-50 px-4 py-3">
        <p className="text-sm text-amber-950">
          <span className="font-semibold">Nemesis vowel:</span> /{boss_ipa}/ gets
          extra reps in today&apos;s workout.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onStartSession}
          className="py-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white font-bold text-lg shadow-lg shadow-indigo-200/60 transition-all"
        >
          {today.session_completed
            ? "Daily session (~10 min)"
            : "Start today’s session"}
        </button>
        <button
          type="button"
          onClick={onLivePractice}
          className="py-4 rounded-2xl bg-violet-600 hover:bg-violet-700 active:scale-[0.99] text-white font-bold text-lg shadow-lg shadow-violet-200/60 transition-all border-2 border-violet-400/30"
        >
          Live tuner
        </button>
      </div>
      <p className="text-xs text-slate-400 text-center -mt-4">
        Live tuner = real-time vowel placement · Session = scored drills & streak
      </p>

      <section>
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-3">
          Vowel mastery
        </h3>
        <MasteryGrid
          mastery={data.mastery}
          bossVowel={data.boss_vowel}
          compact
        />
      </section>

      <section>
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-3">
          Consistency
        </h3>
        <PracticeCalendar days={data.calendar} />
      </section>

      <div className="flex flex-wrap gap-4 pt-2 border-t border-slate-100 text-sm">
        <button
          type="button"
          onClick={onFreePractice}
          className="font-medium text-indigo-600 hover:text-indigo-800 transition-colors"
        >
          Free practice →
        </button>
        <button
          type="button"
          onClick={onRecalibrate}
          className="font-medium text-slate-400 hover:text-slate-600 transition-colors"
        >
          Recalibrate
        </button>
      </div>
    </div>
  );
};
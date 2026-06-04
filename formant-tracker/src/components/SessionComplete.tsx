import React from "react";
import type { SessionCompleteResponse } from "../api/api";

interface SessionCompleteProps {
  result: SessionCompleteResponse;
  onDone: () => void;
}

export const SessionComplete: React.FC<SessionCompleteProps> = ({
  result,
  onDone,
}) => (
  <div className="text-center py-6 space-y-8">
    <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-100 text-3xl">
      ✓
    </div>
    <div>
      <h2 className="text-2xl font-bold text-slate-900">Session complete</h2>
      <p className="text-slate-500 mt-2">{result.message}</p>
    </div>

    <div className="grid grid-cols-3 gap-3 max-w-sm mx-auto">
      <div className="rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 p-4 text-white shadow-md">
        <div className="text-3xl font-black">{result.streak}</div>
        <div className="text-[10px] font-semibold uppercase opacity-90 mt-1">
          streak
        </div>
      </div>
      <div className="rounded-2xl bg-slate-900 p-4 text-white">
        <div className="text-3xl font-black">{result.xp_earned}</div>
        <div className="text-[10px] font-semibold uppercase text-slate-400 mt-1">
          XP
        </div>
      </div>
      <div className="rounded-2xl bg-slate-50 border border-slate-100 p-4">
        <div className="text-3xl font-black text-slate-900">{result.reps}</div>
        <div className="text-[10px] font-semibold uppercase text-slate-400 mt-1">
          {result.stars}★
        </div>
      </div>
    </div>

    <button
      type="button"
      onClick={onDone}
      className="px-10 py-3.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-lg shadow-indigo-200/50 transition-all hover:scale-[1.02]"
    >
      Back to home
    </button>
  </div>
);
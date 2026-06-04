import React from "react";
import type { CalendarDay } from "../api/api";

interface PracticeCalendarProps {
  days: CalendarDay[];
}

export const PracticeCalendar: React.FC<PracticeCalendarProps> = ({ days }) => {
  const recent = days.slice(-28);

  return (
    <div className="rounded-xl bg-slate-50/80 border border-slate-100 p-4">
      <div className="flex flex-wrap gap-1.5 justify-center sm:justify-start">
        {recent.map((d) => {
          const bg = d.completed
            ? "bg-emerald-500 shadow-sm"
            : d.reps > 0
              ? "bg-emerald-300/80"
              : "bg-slate-200";
          return (
            <div
              key={d.date}
              title={`${d.date}: ${d.reps} reps${d.completed ? " · session ✓" : ""}`}
              className={`w-3.5 h-3.5 rounded-md ${bg} transition-transform hover:scale-125`}
            />
          );
        })}
      </div>
      <p className="text-xs text-slate-400 mt-3 text-center sm:text-left">
        Last 4 weeks — darker = session completed
      </p>
    </div>
  );
};
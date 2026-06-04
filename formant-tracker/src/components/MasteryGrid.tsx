import React from "react";
import type { MasteryStatus } from "../api/api";

const TIER_STYLES: Record<
  MasteryStatus["tier"],
  { bg: string; ring: string; label: string; dot: string }
> = {
  new: {
    bg: "bg-slate-50",
    ring: "ring-slate-200",
    label: "New",
    dot: "bg-slate-300",
  },
  warming: {
    bg: "bg-amber-50",
    ring: "ring-amber-200",
    label: "Warming",
    dot: "bg-amber-400",
  },
  sharp: {
    bg: "bg-sky-50",
    ring: "ring-sky-200",
    label: "Sharp",
    dot: "bg-sky-500",
  },
  locked: {
    bg: "bg-emerald-50",
    ring: "ring-emerald-300",
    label: "Locked",
    dot: "bg-emerald-500",
  },
};

interface MasteryGridProps {
  mastery: MasteryStatus[];
  bossVowel?: string;
  compact?: boolean;
}

export const MasteryGrid: React.FC<MasteryGridProps> = ({
  mastery,
  bossVowel,
  compact = false,
}) => (
  <div
    className={`grid gap-2 ${compact ? "grid-cols-4 sm:grid-cols-6" : "grid-cols-3 sm:grid-cols-4 md:grid-cols-6"}`}
  >
    {mastery.map((m) => {
      const style = TIER_STYLES[m.tier];
      const isBoss = m.vowel === bossVowel;
      return (
        <div
          key={m.vowel}
          title={
            m.best_7d != null
              ? `7d best L²: ${m.best_7d.toFixed(2)} · ${m.reps_7d} reps`
              : "Not drilled this week"
          }
          className={`relative rounded-xl ring-1 ${style.ring} ${style.bg} px-2 py-2.5 text-center transition-transform hover:scale-[1.02]
            ${isBoss ? "ring-2 ring-orange-400 ring-offset-2" : ""}`}
        >
          {isBoss && (
            <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 text-[9px] font-bold uppercase tracking-wide bg-orange-500 text-white px-1.5 py-0.5 rounded-full whitespace-nowrap">
              boss
            </span>
          )}
          <div className="text-base font-bold text-slate-800">/{m.ipa}/</div>
          <div className="flex items-center justify-center gap-1 mt-1">
            <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
            {!compact && (
              <span className="text-[10px] font-medium text-slate-500">
                {style.label}
              </span>
            )}
          </div>
        </div>
      );
    })}
  </div>
);
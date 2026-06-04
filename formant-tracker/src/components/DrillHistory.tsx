import React from "react";
import type { HistoryEntry, VowelTarget } from "../api/api";

interface DrillHistoryProps {
  history: HistoryEntry[];
  targets: VowelTarget[];
}

const targetLabel = (vowelId: string, targets: VowelTarget[]) => {
  const match = targets.find((t) => t.vowel === vowelId);
  return match ? `/${match.ipa}/` : vowelId;
};

export const DrillHistory: React.FC<DrillHistoryProps> = ({
  history,
  targets,
}) => {
  if (history.length === 0) {
    return (
      <p className="text-sm text-slate-400 italic py-4">
        No drills yet — start a session and they&apos;ll show up here.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-100">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400">
            <th className="py-3 px-4 font-semibold">Time</th>
            <th className="py-3 px-4 font-semibold">Vowel</th>
            <th className="py-3 px-4 font-semibold">L²</th>
            <th className="py-3 px-4 font-semibold hidden sm:table-cell">Hz</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {history.slice(0, 15).map((row) => (
            <tr
              key={row.id}
              className="hover:bg-indigo-50/30 transition-colors"
            >
              <td className="py-2.5 px-4 font-mono text-xs text-slate-400 whitespace-nowrap">
                {new Date(row.timestamp.replace(" ", "T")).toLocaleString(
                  undefined,
                  { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" },
                )}
              </td>
              <td className="py-2.5 px-4 font-semibold text-slate-800">
                {targetLabel(row.target_vowel, targets)}
              </td>
              <td className="py-2.5 px-4 font-mono text-slate-600 tabular-nums">
                {row.euclidean_score.toFixed(3)}
              </td>
              <td className="py-2.5 px-4 font-mono text-xs text-slate-400 hidden sm:table-cell tabular-nums">
                {row.raw_f1.toFixed(0)} / {row.raw_f2.toFixed(0)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
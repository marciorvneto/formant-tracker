import React, { useState } from "react";
import type { AnalyzeResponse, Proximity, VowelTarget } from "../api/api";
import { useLiveFormantMonitor } from "../hooks/useLiveFormantMonitor";
import { VowelSpaceChart } from "./VowelSpaceChart";

interface LivePracticeProps {
  targets: VowelTarget[];
  onBack: () => void;
}

const PROXIMITY_UI: Record<
  Proximity,
  { label: string; bg: string; ring: string; hint: string }
> = {
  on_target: {
    label: "On target",
    bg: "bg-emerald-500",
    ring: "ring-emerald-300",
    hint: "Hold it — that’s the shape you want.",
  },
  close: {
    label: "Close",
    bg: "bg-amber-400",
    ring: "ring-amber-200",
    hint: "Small tweak — watch which way the dot drifts.",
  },
  far: {
    label: "Adjust",
    bg: "bg-slate-400",
    ring: "ring-slate-200",
    hint: "Move the red dot toward the blue target.",
  },
};

const ProximityMeter: React.FC<{ sample: AnalyzeResponse | null; isLive: boolean }> = ({
  sample,
  isLive,
}) => {
  const proximity = sample?.proximity ?? "far";
  const ui = PROXIMITY_UI[proximity];
  const score = sample?.euclidean_score;

  return (
    <div
      className={`rounded-2xl p-5 text-center transition-all duration-300 ring-4 ${ui.ring}
        ${isLive && proximity === "on_target" ? "scale-[1.02] shadow-lg" : ""}
        ${!isLive ? "bg-slate-50 border border-slate-100" : ui.bg + " text-white shadow-md"}`}
    >
      {!isLive ? (
        <p className="text-slate-500 text-sm">
          Press <span className="font-semibold">Start live</span> and hold your
          target vowel steadily.
        </p>
      ) : !sample ? (
        <p className={`text-sm ${isLive ? "text-white/90" : "text-slate-500"}`}>
          Listening… sustain the vowel for a second or two.
        </p>
      ) : (
        <>
          <div className="text-2xl font-black tracking-tight">{ui.label}</div>
          <div className="font-mono text-sm mt-1 opacity-90 tabular-nums">
            L² {score?.toFixed(3)}
          </div>
          <p className="text-xs mt-2 opacity-90 max-w-xs mx-auto">{ui.hint}</p>
          {sample && (
            <p className="font-mono text-[10px] mt-3 opacity-75 tabular-nums">
              F1 {sample.raw_f1.toFixed(0)} Hz · F2 {sample.raw_f2.toFixed(0)} Hz
            </p>
          )}
        </>
      )}
    </div>
  );
};

export const LivePractice: React.FC<LivePracticeProps> = ({
  targets,
  onBack,
}) => {
  const [selectedVowel, setSelectedVowel] = useState(targets[0]?.vowel ?? "i");
  const { isLive, sample, trail, error, startLive, stopLive } =
    useLiveFormantMonitor(selectedVowel);

  const active = targets.find((t) => t.vowel === selectedVowel);

  const toggleLive = () => {
    if (isLive) stopLive();
    else startLive();
  };

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => {
          stopLive();
          onBack();
        }}
        className="text-sm font-medium text-slate-500 hover:text-indigo-600 transition-colors"
      >
        ← Back to home
      </button>

      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-violet-600 mb-1">
          Live tuner
        </p>
        <h2 className="text-xl font-bold text-slate-900">
          Muscle-memory practice
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Hold a vowel and watch the red dot chase the target in real time (~2×
          per second). Uses only the last ~1s of audio so it won&apos;t freeze.
          Nothing is logged.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {targets.map((t) => (
          <button
            key={t.vowel}
            type="button"
            disabled={isLive}
            onClick={() => setSelectedVowel(t.vowel)}
            className={`px-3.5 py-1.5 rounded-full text-sm font-medium border transition-all disabled:opacity-40
              ${
                selectedVowel === t.vowel
                  ? "bg-violet-600 text-white border-violet-600"
                  : "bg-white text-slate-600 border-slate-200 hover:border-violet-300"
              }`}
          >
            /{t.ipa}/
          </button>
        ))}
      </div>

      {active && (
        <p className="text-sm text-slate-600 -mt-2">
          Target: <span className="font-medium">{active.hint}</span>
        </p>
      )}

      <ProximityMeter sample={sample} isLive={isLive} />

      <button
        type="button"
        onClick={toggleLive}
        className={`w-full py-4 rounded-2xl font-bold text-lg text-white shadow-lg transition-all
          ${isLive ? "bg-rose-500 hover:bg-rose-600 shadow-rose-200/50 animate-pulse" : "bg-violet-600 hover:bg-violet-700 shadow-violet-200/50"}`}
      >
        {isLive ? "Stop live feedback" : "Start live feedback"}
      </button>

      {error && (
        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {active && (
        <VowelSpaceChart
          targetVowel={active.ipa}
          targetF1={sample?.target_norm_f1 ?? active.norm_f1}
          targetF2={sample?.target_norm_f2 ?? active.norm_f2}
          userF1={sample?.norm_f1}
          userF2={sample?.norm_f2}
          allTargets={targets}
          userTrail={trail}
          showTargetZone
        />
      )}

      <div className="text-xs text-slate-400 space-y-1 border-t border-slate-100 pt-4">
        <p>
          <span className="text-emerald-600 font-medium">Green zone</span> = within
          “on target” distance (L² &lt; 0.35).
        </p>
        <p>
          Tip: exaggerate slightly, then relax — the trail dots show where you’ve
          been.
        </p>
      </div>
    </div>
  );
};
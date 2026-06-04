import React, { useMemo, useState } from "react";
import type { AnalyzeResponse, Proximity, VowelTarget } from "../api/api";
import { useLiveFormantMonitor } from "../hooks/useLiveFormantMonitor";
import { getArticulatoryFeedback } from "../utils/articulatoryFeedback";
import {
  qualityMessage,
  type LiveDisplayPoint,
  type LiveSignalQuality,
} from "../utils/liveDisplay";
import { VowelSpaceChart } from "./VowelSpaceChart";

interface LivePracticeProps {
  targets: VowelTarget[];
  onBack: () => void;
}

const PROXIMITY_STYLES: Record<
  Proximity,
  { label: string; badge: string; meter: string; ring: string }
> = {
  on_target: {
    label: "On target",
    badge: "bg-emerald-100 text-emerald-800",
    meter: "bg-emerald-500",
    ring: "ring-emerald-200",
  },
  close: {
    label: "Close",
    badge: "bg-amber-100 text-amber-900",
    meter: "bg-amber-400",
    ring: "ring-amber-200",
  },
  far: {
    label: "Adjust",
    badge: "bg-slate-100 text-slate-700",
    meter: "bg-slate-400",
    ring: "ring-slate-200",
  },
};

const CoachingPanel: React.FC<{
  sample: AnalyzeResponse | null;
  display: LiveDisplayPoint | null;
  signalQuality: LiveSignalQuality;
  isLive: boolean;
  wordHint: string;
}> = ({ sample, display, signalQuality, isLive, wordHint }) => {
  const [showTechnical, setShowTechnical] = useState(false);

  if (!isLive) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
        Press <span className="font-semibold text-slate-800">Start live</span>,
        hold <span className="font-medium">/{wordHint}/</span> steadily, and
        coaching will appear here as you go.
      </div>
    );
  }

  const sustainMsg = qualityMessage(signalQuality);

  if (!sample && !display) {
    return (
      <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-5 text-sm text-violet-900">
        Listening… hold the vowel for about a second so we can read your
        tongue position.
      </div>
    );
  }

  if (sustainMsg && signalQuality !== "good" && signalQuality !== "jumping") {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
        <span className="font-semibold">Sustain check — </span>
        {sustainMsg}
      </div>
    );
  }

  const point = display ?? sample;
  if (!point || !sample) return null;

  const coaching = getArticulatoryFeedback(
    point.norm_f1,
    point.norm_f2,
    sample.target_norm_f1,
    sample.target_norm_f2,
    display?.proximity ?? sample.proximity,
  );
  const style = PROXIMITY_STYLES[display?.proximity ?? sample.proximity];

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ring-2 ${style.ring} transition-all`}
    >
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <span
          className={`text-xs font-bold uppercase tracking-wide px-2.5 py-1 rounded-full ${style.badge}`}
        >
          {style.label}
        </span>
        <span className="text-sm font-semibold text-slate-800">
          {coaching.headline}
        </span>
      </div>

      <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
        {coaching.tips.map((tip) => (
          <li key={tip} className="flex gap-2">
            <span className="text-violet-500 mt-0.5 shrink-0">→</span>
            <span>{tip}</span>
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={() => setShowTechnical((v) => !v)}
        className="mt-4 text-xs text-slate-400 hover:text-slate-600 transition-colors"
      >
        {showTechnical ? "Hide" : "Show"} technical readout
      </button>
      {showTechnical && (
        <p className="mt-2 font-mono text-[11px] text-slate-400 tabular-nums">
          L² {sample.euclidean_score.toFixed(3)} · tongue estimate F1{" "}
          {sample.raw_f1.toFixed(0)} Hz · F2 {sample.raw_f2.toFixed(0)} Hz
        </p>
      )}
    </div>
  );
};

export const LivePractice: React.FC<LivePracticeProps> = ({
  targets,
  onBack,
}) => {
  const [selectedVowel, setSelectedVowel] = useState(targets[0]?.vowel ?? "i");
  const { isLive, sample, display, trail, signalQuality, error, startLive, stopLive } =
    useLiveFormantMonitor(selectedVowel);

  const active = useMemo(
    () => targets.find((t) => t.vowel === selectedVowel),
    [targets, selectedVowel],
  );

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
          Hold a steady vowel on a <span className="font-medium">full breath</span>{" "}
          (3–4 seconds). The dot is smoothed — when air runs out, pause and start
          again instead of chasing jumps.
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
          English words: <span className="font-medium">{active.hint}</span>
        </p>
      )}

      <CoachingPanel
        sample={sample}
        display={display}
        signalQuality={signalQuality}
        isLive={isLive}
        wordHint={active?.ipa ?? "?"}
      />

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
        <>
          {isLive && signalQuality !== "idle" && signalQuality !== "good" && (
            <p className="text-xs text-center text-amber-700 font-medium">
              {signalQuality === "jumping"
                ? "Stabilizing…"
                : "Low sustain — breathe and retry"}
            </p>
          )}
          <VowelSpaceChart
            targetVowel={active.ipa}
            targetF1={sample?.target_norm_f1 ?? active.norm_f1}
            targetF2={sample?.target_norm_f2 ?? active.norm_f2}
            userF1={display?.norm_f1}
            userF2={display?.norm_f2}
            userDotMuted={signalQuality === "weak" || signalQuality === "noisy"}
            allTargets={targets}
            userTrail={trail}
            showTargetZone
          />
        </>
      )}

      <div className="text-xs text-slate-400 border-t border-slate-100 pt-4">
        <p>
          <span className="text-emerald-600 font-medium">Green ring</span> on the
          chart = on-target zone. Coaching updates ~2× per second from your last
          second of audio.
        </p>
      </div>
    </div>
  );
};
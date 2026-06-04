import React, { useState } from "react";
import { useAudioRecorder } from "../hooks/useAudioRecorder";
import {
  apiCompleteSession,
  apiDrill,
  type DrillResponse,
  type SessionPlanResponse,
  type SessionCompleteResponse,
  type VowelTarget,
} from "../api/api";
import { VowelSpaceChart } from "./VowelSpaceChart";

interface DailySessionProps {
  sessionId: number;
  plan: SessionPlanResponse;
  targets: VowelTarget[];
  onFinished: (result: SessionCompleteResponse) => void;
  onExit: () => void;
}

const Stars: React.FC<{ count: number }> = ({ count }) => (
  <span className="text-amber-400 text-2xl tracking-tight drop-shadow-sm">
    {"★".repeat(count)}
    <span className="text-slate-200">{"★".repeat(3 - count)}</span>
  </span>
);

export const DailySession: React.FC<DailySessionProps> = ({
  sessionId,
  plan,
  targets,
  onFinished,
  onExit,
}) => {
  const { isRecording, startRecording, stopRecording } = useAudioRecorder();
  const [stepIndex, setStepIndex] = useState(0);
  const [lastDrill, setLastDrill] = useState<DrillResponse | null>(null);
  const [sessionXp, setSessionXp] = useState(0);
  const [sessionStars, setSessionStars] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);

  const step = plan.steps[stepIndex];
  const activeTarget = targets.find((t) => t.vowel === step?.vowel);
  const progress = ((stepIndex + (lastDrill ? 0.5 : 0)) / plan.steps.length) * 100;
  const canComplete = stepIndex >= 8;

  const handleRecord = async () => {
    setError(null);
    if (isRecording) {
      try {
        const blob = await stopRecording();
        const result = await apiDrill(blob, step.vowel, sessionId);
        setLastDrill(result);
        setSessionXp((x) => x + result.xp);
        setSessionStars((s) => s + result.stars);

        if (stepIndex + 1 >= plan.steps.length) {
          await finishSession();
        } else {
          setStepIndex((i) => i + 1);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Drill failed.");
      }
    } else {
      setLastDrill(null);
      await startRecording();
    }
  };

  const finishSession = async () => {
    setCompleting(true);
    setError(null);
    try {
      const result = await apiCompleteSession(sessionId);
      onFinished(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not complete session.");
    } finally {
      setCompleting(false);
    }
  };

  if (!step) return null;

  const kindStyles =
    step.kind === "boss"
      ? "bg-orange-500 text-white"
      : step.kind === "warmup"
        ? "bg-emerald-500 text-white"
        : "bg-indigo-500 text-white";

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center text-sm">
        <button
          type="button"
          onClick={onExit}
          className="font-medium text-slate-500 hover:text-indigo-600 transition-colors"
        >
          ← Exit
        </button>
        <span className="text-slate-400 font-mono text-xs tabular-nums">
          {stepIndex + 1} / {plan.steps.length}
        </span>
      </div>

      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500 ease-out rounded-full"
          style={{ width: `${Math.min(progress, 100)}%` }}
        />
      </div>

      <div className="text-center py-4">
        <span
          className={`inline-block text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full ${kindStyles}`}
        >
          {step.label}
        </span>
        <h2 className="text-5xl font-black text-slate-900 mt-4 tracking-tight">
          /{step.ipa}/
        </h2>
        <p className="text-slate-500 mt-2 text-sm">{step.hint}</p>
      </div>

      {lastDrill && (
        <div className="flex flex-col sm:flex-row justify-center items-center gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-100">
          <Stars count={lastDrill.stars} />
          <span className="font-mono text-sm text-slate-600">
            L² {lastDrill.euclidean_score.toFixed(3)}
          </span>
          <span className="text-sm font-semibold text-indigo-600">
            +{lastDrill.xp} XP
          </span>
        </div>
      )}

      <p className="text-center text-xs text-slate-400 font-mono">
        {sessionXp} XP · {sessionStars} stars this session
      </p>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-100 text-red-800 text-sm">
          {error}
        </div>
      )}

      <div className="flex flex-col items-center gap-4">
        <button
          type="button"
          onClick={handleRecord}
          disabled={completing}
          className={`min-w-[200px] px-10 py-4 rounded-full font-bold text-white text-lg shadow-lg transition-all disabled:opacity-50
            ${isRecording ? "bg-rose-500 hover:bg-rose-600 shadow-rose-200/50 scale-105 animate-pulse" : "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-200/50 hover:scale-[1.02]"}`}
        >
          {isRecording ? "Stop & score" : "Record"}
        </button>

        {canComplete && stepIndex < plan.steps.length && (
          <button
            type="button"
            onClick={finishSession}
            disabled={completing}
            className="text-sm font-medium text-emerald-600 hover:text-emerald-800 transition-colors"
          >
            Finish early & save streak ({stepIndex} reps)
          </button>
        )}
      </div>

      {activeTarget && lastDrill && (
        <VowelSpaceChart
          targetVowel={activeTarget.ipa}
          targetF1={lastDrill.target_norm_f1}
          targetF2={lastDrill.target_norm_f2}
          userF1={lastDrill.norm_f1}
          userF2={lastDrill.norm_f2}
          allTargets={targets}
        />
      )}
    </div>
  );
};
import React, { useCallback, useEffect, useState } from "react";
import { useAudioRecorder } from "./hooks/useAudioRecorder";
import {
  apiCalibrate,
  apiDrill,
  apiGetCalibration,
  apiGetDashboard,
  apiGetHistory,
  apiGetTargets,
  apiStartSession,
  type CalibrationResponse,
  type DashboardResponse,
  type DrillResponse,
  type HistoryEntry,
  type SessionCompleteResponse,
  type SessionStartResponse,
  type VowelTarget,
} from "./api/api";
import { VowelSpaceChart } from "./components/VowelSpaceChart";
import { DrillHistory } from "./components/DrillHistory";
import { Dashboard } from "./components/Dashboard";
import { DailySession } from "./components/DailySession";
import { SessionComplete } from "./components/SessionComplete";
import { LivePractice } from "./components/LivePractice";

type Phase = "CALIBRATION_I" | "CALIBRATION_U" | "CALIBRATION_A";
type View =
  | "HOME"
  | "SESSION"
  | "SESSION_DONE"
  | "LIVE_PRACTICE"
  | "FREE_PRACTICE"
  | "CALIBRATION";

export const App: React.FC = () => {
  const { isRecording, startRecording, stopRecording } = useAudioRecorder();

  const [view, setView] = useState<View>("HOME");
  const [calPhase, setCalPhase] = useState<Phase>("CALIBRATION_I");
  const [anchors, setAnchors] = useState<{ i?: Blob; u?: Blob; a?: Blob }>({});
  const [calibration, setCalibration] = useState<CalibrationResponse | null>(
    null,
  );
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [targets, setTargets] = useState<VowelTarget[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [session, setSession] = useState<SessionStartResponse | null>(null);
  const [sessionResult, setSessionResult] =
    useState<SessionCompleteResponse | null>(null);

  const [selectedVowel, setSelectedVowel] = useState<string>("i");
  const [lastDrill, setLastDrill] = useState<DrillResponse | null>(null);

  const refreshAll = useCallback(async () => {
    const [d, t, h] = await Promise.all([
      apiGetDashboard(),
      apiGetTargets(),
      apiGetHistory(),
    ]);
    setDashboard(d);
    setTargets(t);
    setHistory(h);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const existing = await apiGetCalibration();
        if (existing) {
          setCalibration(existing);
          await refreshAll();
        } else {
          setView("CALIBRATION");
        }
      } catch (e) {
        console.error(e);
        setError("Could not reach the backend. Is it running on port 8000?");
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshAll]);

  const handleCalibrationCapture = async () => {
    setError(null);
    if (isRecording) {
      const blob = await stopRecording();
      if (calPhase === "CALIBRATION_I") {
        setAnchors((prev) => ({ ...prev, i: blob }));
        setCalPhase("CALIBRATION_U");
      } else if (calPhase === "CALIBRATION_U") {
        setAnchors((prev) => ({ ...prev, u: blob }));
        setCalPhase("CALIBRATION_A");
      } else if (calPhase === "CALIBRATION_A") {
        try {
          const result = await apiCalibrate(anchors.i!, anchors.u!, blob);
          setCalibration(result);
          setView("HOME");
          await refreshAll();
        } catch (e) {
          setError(
            e instanceof Error ? e.message : "Calibration failed.",
          );
        }
      }
    } else {
      await startRecording();
    }
  };

  const handleStartSession = async () => {
    setError(null);
    try {
      const started = await apiStartSession();
      setSession(started);
      setView("SESSION");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start session.");
    }
  };

  const handleSessionFinished = async (result: SessionCompleteResponse) => {
    setSessionResult(result);
    setSession(null);
    setView("SESSION_DONE");
    await refreshAll();
  };

  const handleFreePracticeCapture = async () => {
    setError(null);
    if (isRecording) {
      try {
        const blob = await stopRecording();
        const result = await apiDrill(blob, selectedVowel);
        setLastDrill(result);
        await refreshAll();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Drill failed.");
      }
    } else {
      await startRecording();
    }
  };

  const startRecalibration = () => {
    setView("CALIBRATION");
    setCalPhase("CALIBRATION_I");
    setAnchors({});
    setLastDrill(null);
    setError(null);
  };

  const calInstructions = () => {
    switch (calPhase) {
      case "CALIBRATION_I":
        return "Record pt-BR /i/ (e.g., 'saci')";
      case "CALIBRATION_U":
        return "Record pt-BR /u/ (e.g., 'urubu')";
      case "CALIBRATION_A":
        return "Record pt-BR /a/ (e.g., 'pá')";
    }
  };

  const calStep =
    calPhase === "CALIBRATION_I" ? 1 : calPhase === "CALIBRATION_U" ? 2 : 3;
  const activeTarget = targets.find((t) => t.vowel === selectedVowel);

  if (loading) {
    return (
      <div className="min-h-svh flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <div className="h-8 w-8 rounded-full border-2 border-indigo-200 border-t-indigo-600 animate-spin" />
          <span className="text-sm font-medium">Loading…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-svh py-6 sm:py-10 px-4">
      <div className="mx-auto max-w-2xl">
        <header className="mb-6 text-center sm:text-left">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600 mb-1">
            American English
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Vowel Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-500 max-w-md">
            Daily vowel practice — streaks, mastery, and acoustic feedback.
          </p>
        </header>

        <main className="rounded-2xl bg-white/80 backdrop-blur-sm border border-slate-200/80 shadow-xl shadow-slate-200/50 p-6 sm:p-8">
          {error && (
            <div
              role="alert"
              className="mb-6 p-4 rounded-xl bg-red-50 border border-red-100 text-red-800 text-sm"
            >
              {error}
            </div>
          )}

          {view === "CALIBRATION" && (
            <div className="text-center sm:text-left">
              <div className="flex gap-2 mb-6">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                      n <= calStep ? "bg-indigo-500" : "bg-slate-200"
                    }`}
                  />
                ))}
              </div>
              <h2 className="text-xl font-semibold text-slate-900">
                {calInstructions()}
              </h2>
              <p className="text-sm text-slate-500 mt-2 mb-6">
                Step {calStep} of 3 — Portuguese anchors map your vowel space.
              </p>
              <button
                type="button"
                onClick={handleCalibrationCapture}
                className={`inline-flex items-center justify-center min-w-[160px] px-8 py-3 rounded-full font-semibold text-white shadow-md transition-all
                  ${isRecording ? "bg-rose-500 hover:bg-rose-600 shadow-rose-200 animate-pulse scale-105" : "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-200 hover:shadow-lg"}`}
              >
                {isRecording ? "Stop recording" : "Start recording"}
              </button>
            </div>
          )}

          {view === "HOME" && dashboard && calibration && (
            <Dashboard
              data={dashboard}
              onStartSession={handleStartSession}
              onLivePractice={() => setView("LIVE_PRACTICE")}
              onFreePractice={() => {
                setView("FREE_PRACTICE");
                setLastDrill(null);
              }}
              onRecalibrate={startRecalibration}
            />
          )}

          {view === "LIVE_PRACTICE" && targets.length > 0 && (
            <LivePractice
              targets={targets}
              onBack={() => setView("HOME")}
            />
          )}

          {view === "SESSION" && session && (
            <DailySession
              sessionId={session.session_id}
              plan={session.plan}
              targets={targets}
              onFinished={handleSessionFinished}
              onExit={() => {
                setSession(null);
                setView("HOME");
              }}
            />
          )}

          {view === "SESSION_DONE" && sessionResult && (
            <SessionComplete
              result={sessionResult}
              onDone={() => {
                setSessionResult(null);
                setView("HOME");
              }}
            />
          )}

          {view === "FREE_PRACTICE" && calibration && (
            <div>
              <button
                type="button"
                onClick={() => setView("HOME")}
                className="text-sm font-medium text-slate-500 hover:text-indigo-600 mb-6 transition-colors"
              >
                ← Back to home
              </button>
              <h2 className="text-xl font-semibold text-slate-900 mb-1">
                Free practice
              </h2>
              {activeTarget && (
                <p className="text-slate-500 text-sm mb-4">
                  /{activeTarget.ipa}/ — {activeTarget.hint}
                </p>
              )}
              <div className="flex flex-wrap gap-2 mb-6">
                {targets.map((t) => (
                  <button
                    key={t.vowel}
                    type="button"
                    onClick={() => {
                      setSelectedVowel(t.vowel);
                      setLastDrill(null);
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-sm font-medium border transition-all
                      ${
                        selectedVowel === t.vowel
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                          : "bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-700"
                      }`}
                  >
                    /{t.ipa}/
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleFreePracticeCapture}
                className={`mb-6 px-8 py-3 rounded-full font-semibold text-white shadow-md transition-all
                  ${isRecording ? "bg-rose-500 animate-pulse" : "bg-indigo-600 hover:bg-indigo-700"}`}
              >
                {isRecording ? "Stop" : "Record"}
              </button>
              {lastDrill && activeTarget && (
                <div className="space-y-4">
                  <p className="font-mono text-sm text-slate-600 bg-slate-50 rounded-lg px-4 py-2 inline-block">
                    L² {lastDrill.euclidean_score.toFixed(3)} ·{" "}
                    <span className="text-amber-500">
                      {"★".repeat(lastDrill.stars)}
                      {"☆".repeat(3 - lastDrill.stars)}
                    </span>{" "}
                    · +{lastDrill.xp} XP
                  </p>
                  <VowelSpaceChart
                    targetVowel={activeTarget.ipa}
                    targetF1={lastDrill.target_norm_f1}
                    targetF2={lastDrill.target_norm_f2}
                    userF1={lastDrill.norm_f1}
                    userF2={lastDrill.norm_f2}
                    allTargets={targets}
                  />
                </div>
              )}
              <div className="mt-10 pt-8 border-t border-slate-100">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400 mb-4">
                  Recent drills
                </h3>
                <DrillHistory history={history} targets={targets} />
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
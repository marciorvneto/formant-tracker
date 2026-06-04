// src/App.tsx
import React, { useState } from "react";
import { useAudioRecorder } from "./hooks/useAudioRecorder";
import { apiCalibrate, apiDrill } from "./api/api";
import { VowelSpaceChart } from "./components/VowelSpaceChart";

type Phase = "CALIBRATION_I" | "CALIBRATION_U" | "CALIBRATION_A" | "DRILL";

export const App: React.FC = () => {
  const { isRecording, startRecording, stopRecording } = useAudioRecorder();

  const [phase, setPhase] = useState<Phase>("CALIBRATION_I");
  const [anchors, setAnchors] = useState<{ i?: Blob; u?: Blob; a?: Blob }>({});

  // Drill State
  const [drillScore, setDrillScore] = useState<number | null>(null);
  const [userCoords, setUserCoords] = useState<{
    f1: number;
    f2: number;
  } | null>(null);

  // Target: Native English /i/ (Example Lobanov-normalized centroid)
  const TARGET_VOWEL = "i";
  const TARGET_F1_N = -2.0;
  const TARGET_F2_N = 2.5;

  const handleCapture = async () => {
    if (isRecording) {
      const blob = await stopRecording();

      if (phase === "CALIBRATION_I") {
        setAnchors((prev) => ({ ...prev, i: blob }));
        setPhase("CALIBRATION_U");
      } else if (phase === "CALIBRATION_U") {
        setAnchors((prev) => ({ ...prev, u: blob }));
        setPhase("CALIBRATION_A");
      } else if (phase === "CALIBRATION_A") {
        // Execute Calibration API Call
        try {
          await apiCalibrate(anchors.i!, anchors.u!, blob);
          setPhase("DRILL");
        } catch (error) {
          console.error("Calibration failed:", error);
          // In a production app, handle the reset/retry state here
        }
      } else if (phase === "DRILL") {
        // Execute Drill API Call
        try {
          const result = await apiDrill(
            blob,
            TARGET_VOWEL,
            TARGET_F1_N,
            TARGET_F2_N,
          );
          setDrillScore(result.euclidean_score);
          setUserCoords({ f1: result.norm_f1, f2: result.norm_f2 });
        } catch (error) {
          console.error("Drill failed:", error);
        }
      }
    } else {
      await startRecording();
    }
  };

  const getPhaseInstructions = () => {
    switch (phase) {
      case "CALIBRATION_I":
        return "Record pt-BR /i/ (e.g., 'saci')";
      case "CALIBRATION_U":
        return "Record pt-BR /u/ (e.g., 'urubu')";
      case "CALIBRATION_A":
        return "Record pt-BR /a/ (e.g., 'pá')";
      case "DRILL":
        return `Target English /${TARGET_VOWEL}/`;
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center py-12 font-sans">
      <div className="w-full max-w-2xl bg-white p-8 rounded-lg shadow-md">
        <h1 className="text-2xl font-bold mb-6 text-slate-800 border-b pb-2">
          Phonetic Vowel Tracker
        </h1>

        <div className="mb-6">
          <h2 className="text-xl font-semibold text-slate-700">
            {getPhaseInstructions()}
          </h2>
          <button
            onClick={handleCapture}
            className={`mt-4 px-6 py-2 rounded-full font-bold text-white transition-colors
              ${isRecording ? "bg-red-500 hover:bg-red-600 animate-pulse" : "bg-blue-600 hover:bg-blue-700"}`}
          >
            {isRecording ? "Stop Recording" : "Start Recording"}
          </button>
        </div>

        {phase === "DRILL" && (
          <div className="mt-8 border-t pt-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-slate-700">
                Acoustic Feedback
              </h3>
              {drillScore !== null && (
                <span className="bg-slate-100 px-3 py-1 rounded text-sm font-mono border">
                  L² Norm: {drillScore.toFixed(3)}
                </span>
              )}
            </div>

            <VowelSpaceChart
              targetVowel={TARGET_VOWEL}
              targetF1={TARGET_F1_N}
              targetF2={TARGET_F2_N}
              userF1={userCoords?.f1}
              userF2={userCoords?.f2}
            />
          </div>
        )}
      </div>
    </div>
  );
};

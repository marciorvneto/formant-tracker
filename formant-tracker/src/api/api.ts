import { getTzOffsetMinutes } from "../utils/tz";

export interface AnchorFormants {
  f1: number;
  f2: number;
}

export interface CalibrationResponse {
  mu_f1: number;
  sigma_f1: number;
  mu_f2: number;
  sigma_f2: number;
  anchors: Record<string, AnchorFormants>;
}

export interface VowelTarget {
  vowel: string;
  ipa: string;
  hint: string;
  target_f1_hz: number;
  target_f2_hz: number;
  norm_f1: number;
  norm_f2: number;
}

export type Proximity = "on_target" | "close" | "far";

export interface AnalyzeResponse {
  euclidean_score: number;
  raw_f1: number;
  raw_f2: number;
  norm_f1: number;
  norm_f2: number;
  target_norm_f1: number;
  target_norm_f2: number;
  proximity: Proximity;
  stable: boolean;
  peak_intensity_db: number;
  quality: "good" | "weak" | "noisy";
}

export interface DrillResponse {
  euclidean_score: number;
  raw_f1: number;
  raw_f2: number;
  norm_f1: number;
  norm_f2: number;
  target_norm_f1: number;
  target_norm_f2: number;
  target_f1_hz: number;
  target_f2_hz: number;
  stars: number;
  xp: number;
}

export interface HistoryEntry {
  id: number;
  target_vowel: string;
  raw_f1: number;
  raw_f2: number;
  norm_f1: number;
  norm_f2: number;
  euclidean_score: number;
  timestamp: string;
  stars?: number;
  xp?: number;
}

export type MasteryTier = "new" | "warming" | "sharp" | "locked";

export interface MasteryStatus {
  vowel: string;
  ipa: string;
  tier: MasteryTier;
  reps_7d: number;
  best_7d: number | null;
  avg_7d: number | null;
}

export interface CalendarDay {
  date: string;
  completed: boolean;
  reps: number;
}

export interface TodayStats {
  reps: number;
  xp: number;
  stars: number;
  session_completed: boolean;
  vowels_touched: number;
}

export interface DashboardResponse {
  streak: number;
  total_xp: number;
  today: TodayStats;
  mastery: MasteryStatus[];
  calendar: CalendarDay[];
  boss_vowel: string;
  boss_ipa: string;
}

export interface SessionStep {
  vowel: string;
  ipa: string;
  hint: string;
  kind: "warmup" | "quest" | "boss";
  label: string;
}

export interface SessionPlanResponse {
  steps: SessionStep[];
  target_reps: number;
  estimated_minutes: number;
  boss_vowel: string;
  boss_ipa: string;
}

export interface SessionStartResponse {
  session_id: number;
  plan: SessionPlanResponse;
  resumed: boolean;
}

export interface SessionCompleteResponse {
  streak: number;
  xp_earned: number;
  reps: number;
  stars: number;
  message: string;
}

const API_BASE_URL = "http://localhost:8000";

const withTz = (url: string) => {
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}tz_offset=${getTzOffsetMinutes()}`;
};

export const apiCalibrate = async (
  iBlob: Blob,
  uBlob: Blob,
  aBlob: Blob,
): Promise<CalibrationResponse> => {
  const formData = new FormData();
  formData.append("file_i", iBlob, "anchor_i.wav");
  formData.append("file_u", uBlob, "anchor_u.wav");
  formData.append("file_a", aBlob, "anchor_a.wav");

  const response = await fetch(`${API_BASE_URL}/calibrate`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(`Calibration failed: ${response.statusText}`);
  }
  return response.json();
};

export const apiGetCalibration = async (): Promise<CalibrationResponse | null> => {
  const response = await fetch(`${API_BASE_URL}/calibration`);
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Failed to load calibration: ${response.statusText}`);
  }
  return response.json();
};

export const apiGetTargets = async (): Promise<VowelTarget[]> => {
  const response = await fetch(`${API_BASE_URL}/targets`);
  if (!response.ok) {
    throw new Error(`Failed to load targets: ${response.statusText}`);
  }
  return response.json();
};

export const apiGetDashboard = async (): Promise<DashboardResponse> => {
  const response = await fetch(withTz(`${API_BASE_URL}/dashboard`));
  if (!response.ok) {
    throw new Error(`Failed to load dashboard: ${response.statusText}`);
  }
  return response.json();
};

export const apiStartSession = async (): Promise<SessionStartResponse> => {
  const response = await fetch(withTz(`${API_BASE_URL}/session/start`), {
    method: "POST",
  });
  if (!response.ok) {
    throw new Error(`Failed to start session: ${response.statusText}`);
  }
  return response.json();
};

export const apiCompleteSession = async (
  sessionId: number,
): Promise<SessionCompleteResponse> => {
  const response = await fetch(withTz(`${API_BASE_URL}/session/complete`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: sessionId }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(
      (err as { detail?: string }).detail ?? "Could not complete session.",
    );
  }
  return response.json();
};

export const apiAnalyze = async (
  audioBlob: Blob,
  targetVowel: string,
  signal?: AbortSignal,
): Promise<AnalyzeResponse> => {
  const formData = new FormData();
  formData.append("audio", audioBlob, "live.wav");
  formData.append("target_vowel", targetVowel);

  const response = await fetch(`${API_BASE_URL}/analyze`, {
    method: "POST",
    body: formData,
    signal,
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(
      (err as { detail?: string }).detail ?? `Analyze failed: ${response.statusText}`,
    );
  }
  return response.json();
};

export const apiDrill = async (
  audioBlob: Blob,
  targetVowel: string,
  sessionId?: number,
): Promise<DrillResponse> => {
  const formData = new FormData();
  formData.append("audio", audioBlob, "drill.wav");
  formData.append("target_vowel", targetVowel);
  if (sessionId != null) {
    formData.append("session_id", String(sessionId));
  }

  const response = await fetch(`${API_BASE_URL}/drill`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(`Drill failed: ${response.statusText}`);
  }
  return response.json();
};

export const apiGetHistory = async (): Promise<HistoryEntry[]> => {
  const response = await fetch(`${API_BASE_URL}/history`);
  if (!response.ok) {
    throw new Error(`Failed to load history: ${response.statusText}`);
  }
  return response.json();
};
// src/api/api.ts

// Mirroring the backend Pydantic models exactly
export interface CalibrationResponse {
  mu_f1: number;
  sigma_f1: number;
  mu_f2: number;
  sigma_f2: number;
}

export interface DrillResponse {
  euclidean_score: number;
  raw_f1: number;
  raw_f2: number;
  norm_f1: number;
  norm_f2: number;
}

const API_BASE_URL = "http://localhost:8000"; // Adjust if your local port differs

export const apiCalibrate = async (
  iBlob: Blob,
  uBlob: Blob,
  aBlob: Blob,
): Promise<CalibrationResponse> => {
  const formData = new FormData();
  // The backend expects specific field names for the anchors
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

export const apiDrill = async (
  audioBlob: Blob,
  targetVowel: string,
  targetF1: number,
  targetF2: number,
): Promise<DrillResponse> => {
  const formData = new FormData();
  formData.append("audio", audioBlob, "drill.wav");
  formData.append("target_vowel", targetVowel);
  formData.append("target_f1", targetF1.toString());
  formData.append("target_f2", targetF2.toString());

  const response = await fetch(`${API_BASE_URL}/drill`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(`Drill failed: ${response.statusText}`);
  }
  return response.json();
};

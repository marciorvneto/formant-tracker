import type { AnalyzeResponse } from "../api/api";

export type LiveSignalQuality = "good" | "weak" | "noisy" | "jumping" | "idle";

export interface LiveDisplayPoint {
  norm_f1: number;
  norm_f2: number;
  score: number;
  proximity: AnalyzeResponse["proximity"];
  quality: LiveSignalQuality;
}

const EMA_ALPHA = 0.22;
const JUMP_THRESHOLD = 0.4;

function dist(
  a: { norm_f1: number; norm_f2: number },
  b: { norm_f1: number; norm_f2: number },
): number {
  return Math.hypot(a.norm_f1 - b.norm_f1, a.norm_f2 - b.norm_f2);
}

export class LiveDisplaySmoother {
  private smoothed: { norm_f1: number; norm_f2: number } | null = null;
  private jumpCount = 0;

  reset() {
    this.smoothed = null;
    this.jumpCount = 0;
  }

  push(raw: AnalyzeResponse): LiveDisplayPoint | null {
    if (!raw.stable || raw.quality === "weak") {
      this.jumpCount = 0;
      if (!this.smoothed) return null;
      return {
        norm_f1: this.smoothed.norm_f1,
        norm_f2: this.smoothed.norm_f2,
        score: raw.euclidean_score,
        proximity: raw.proximity,
        quality: raw.quality === "weak" ? "weak" : "noisy",
      };
    }

    const incoming = { norm_f1: raw.norm_f1, norm_f2: raw.norm_f2 };

    if (this.smoothed && dist(incoming, this.smoothed) > JUMP_THRESHOLD) {
      this.jumpCount += 1;
      if (this.jumpCount < 2) {
        return {
          norm_f1: this.smoothed.norm_f1,
          norm_f2: this.smoothed.norm_f2,
          score: raw.euclidean_score,
          proximity: raw.proximity,
          quality: "jumping",
        };
      }
    } else {
      this.jumpCount = 0;
    }

    if (!this.smoothed) {
      this.smoothed = { ...incoming };
    } else {
      this.smoothed = {
        norm_f1:
          EMA_ALPHA * incoming.norm_f1 +
          (1 - EMA_ALPHA) * this.smoothed.norm_f1,
        norm_f2:
          EMA_ALPHA * incoming.norm_f2 +
          (1 - EMA_ALPHA) * this.smoothed.norm_f2,
      };
    }

    return {
      norm_f1: this.smoothed.norm_f1,
      norm_f2: this.smoothed.norm_f2,
      score: raw.euclidean_score,
      proximity: raw.proximity,
      quality: "good",
    };
  }
}

export const qualityMessage = (quality: LiveSignalQuality): string | null => {
  switch (quality) {
    case "weak":
      return "Sustain is fading — take a fresh breath and hit the vowel again. The dot jumps when air runs out.";
    case "noisy":
      return "Signal is messy — hold one steady vowel (not a gasp at the end).";
    case "jumping":
      return "Holding steady… ignoring a noisy blip.";
    default:
      return null;
  }
};
import type { Proximity } from "../api/api";

export interface ArticulatoryFeedback {
  headline: string;
  tips: string[];
}

const THRESHOLD = 0.14;

/**
 * Compares your normalized position to the English target.
 * dF1 > 0 → too open; dF1 < 0 → too closed.
 * dF2 > 0 → too front; dF2 < 0 → too back.
 */
export function getArticulatoryFeedback(
  normF1: number,
  normF2: number,
  targetNormF1: number,
  targetNormF2: number,
  proximity: Proximity,
): ArticulatoryFeedback {
  const dOpen = normF1 - targetNormF1;
  const dFront = normF2 - targetNormF2;

  if (proximity === "on_target") {
    return {
      headline: "On target",
      tips: [
        "Hold this jaw height and tongue position — you've found the shape.",
        "Say it again on a few words (head, said, bed) to lock it in.",
      ],
    };
  }

  const openTip =
    dOpen > THRESHOLD
      ? "Vowel is too open: close the jaw slightly and raise the body of the tongue — less space under the tongue."
      : dOpen < -THRESHOLD
        ? "Vowel is too closed: open the jaw a little and let the tongue sit lower — more room in the mouth."
        : null;

  const frontTip =
    dFront > THRESHOLD
      ? "Too front: draw the tongue back from the teeth; ease off spread lips and smiling."
      : dFront < -THRESHOLD
        ? "Too back: bring the tongue forward toward the teeth; a slightly tenser, more frontal tongue body."
        : null;

  const candidates: { mag: number; text: string }[] = [];
  if (openTip) candidates.push({ mag: Math.abs(dOpen), text: openTip });
  if (frontTip) candidates.push({ mag: Math.abs(dFront), text: frontTip });
  candidates.sort((a, b) => b.mag - a.mag);

  if (candidates.length === 0) {
    return {
      headline: proximity === "close" ? "Almost there" : "Fine-tuning",
      tips: [
        "You're close — change jaw height or tongue front/back a tiny amount, not both at once.",
        "Listen for the vowel in a familiar English word (e.g. head for /ɛ/, bit for /ɪ/).",
      ],
    };
  }

  return {
    headline: proximity === "close" ? "Almost — adjust" : "Try this",
    tips: candidates.map((c) => c.text).slice(0, 2),
  };
}
import { useCallback, useEffect, useRef, useState } from "react";
import { apiAnalyze, type AnalyzeResponse } from "../api/api";
import {
  LiveDisplaySmoother,
  type LiveDisplayPoint,
  type LiveSignalQuality,
} from "../utils/liveDisplay";

const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};

const TIMESLICE_MS = 200;
const WINDOW_CHUNKS = 6;
const ANALYZE_INTERVAL_MS = 550;
const MIN_BLOB_BYTES = 2000;
const ANALYZE_TIMEOUT_MS = 6000;
const MAX_CONSECUTIVE_FAILURES = 4;

function buildRollingBlob(chunks: Blob[], mimeType: string): Blob | null {
  if (chunks.length === 0) return null;
  if (chunks.length === 1) return new Blob(chunks, { type: mimeType });

  const recent = chunks.slice(-WINDOW_CHUNKS);
  const needsHeader = recent[0] !== chunks[0];
  const parts = needsHeader ? [chunks[0], ...recent] : recent;
  return new Blob(parts, { type: mimeType });
}

function trimChunks(chunks: Blob[]): Blob[] {
  if (chunks.length <= WINDOW_CHUNKS + 1) return chunks;
  return [chunks[0], ...chunks.slice(-WINDOW_CHUNKS)];
}

export const useLiveFormantMonitor = (targetVowel: string) => {
  const [isLive, setIsLive] = useState(false);
  const [sample, setSample] = useState<AnalyzeResponse | null>(null);
  const [display, setDisplay] = useState<LiveDisplayPoint | null>(null);
  const [trail, setTrail] = useState<{ f1: number; f2: number }[]>([]);
  const [signalQuality, setSignalQuality] = useState<LiveSignalQuality>("idle");
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const busyRef = useRef(false);
  const isLiveRef = useRef(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const failStreakRef = useRef(0);
  const smootherRef = useRef(new LiveDisplaySmoother());
  const vowelRef = useRef(targetVowel);

  vowelRef.current = targetVowel;

  const stopLive = useCallback(() => {
    isLiveRef.current = false;
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.onstop = null;
      recorder.stop();
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    recorderRef.current = null;
    chunksRef.current = [];
    busyRef.current = false;
    failStreakRef.current = 0;
    smootherRef.current.reset();
    setIsLive(false);
    setSignalQuality("idle");
  }, []);

  const tickAnalyze = useCallback(async () => {
    if (!isLiveRef.current || busyRef.current || !recorderRef.current) return;

    const mimeType = recorderRef.current.mimeType;
    const blob = buildRollingBlob(chunksRef.current, mimeType);
    if (!blob || blob.size < MIN_BLOB_BYTES) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const timeout = setTimeout(() => controller.abort(), ANALYZE_TIMEOUT_MS);

    busyRef.current = true;
    try {
      const result = await apiAnalyze(
        blob,
        vowelRef.current,
        controller.signal,
      );
      if (!isLiveRef.current) return;

      failStreakRef.current = 0;
      setSample(result);
      setError(null);

      const point = smootherRef.current.push(result);
      if (point) {
        setDisplay(point);
        setSignalQuality(point.quality);
        if (point.quality === "good") {
          setTrail((prev) => {
            const next = [...prev, { f1: point.norm_f1, f2: point.norm_f2 }];
            return next.slice(-5);
          });
        }
      } else {
        setSignalQuality(result.quality === "weak" ? "weak" : "noisy");
      }

      chunksRef.current = trimChunks(chunksRef.current);
    } catch (e) {
      if (!isLiveRef.current || controller.signal.aborted) return;
      failStreakRef.current += 1;
      const msg = e instanceof Error ? e.message : "";
      if (msg && !msg.includes("too short")) {
        setError(msg);
      }
      if (failStreakRef.current >= MAX_CONSECUTIVE_FAILURES) {
        setError(
          "Live feedback stalled — tap Stop, then Start again.",
        );
      }
    } finally {
      clearTimeout(timeout);
      busyRef.current = false;
    }
  }, []);

  const startLive = useCallback(async () => {
    setError(null);
    setSample(null);
    setDisplay(null);
    setTrail([]);
    smootherRef.current.reset();
    setSignalQuality("idle");
    failStreakRef.current = 0;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: AUDIO_CONSTRAINTS,
      });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      isLiveRef.current = true;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
          chunksRef.current = trimChunks(chunksRef.current);
        }
      };

      recorder.start(TIMESLICE_MS);
      intervalRef.current = setInterval(tickAnalyze, ANALYZE_INTERVAL_MS);
      setIsLive(true);
    } catch {
      isLiveRef.current = false;
      setError("Microphone access denied or unavailable.");
    }
  }, [tickAnalyze]);

  useEffect(() => {
    return () => stopLive();
  }, [stopLive]);

  useEffect(() => {
    if (!isLive) return;
    setSample(null);
    setDisplay(null);
    setTrail([]);
    smootherRef.current.reset();
    setSignalQuality("idle");
    failStreakRef.current = 0;
  }, [targetVowel, isLive]);

  return {
    isLive,
    sample,
    display,
    trail,
    signalQuality,
    error,
    startLive,
    stopLive,
  };
};
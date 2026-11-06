"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/* Minimal typing for the Web Speech API (Safari exposes webkitSpeechRecognition). */
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
}
type Ctor = new () => SpeechRecognitionLike;

function getCtor(): Ctor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Voice dictation. `onText` receives the full transcript for this session (final + interim)
 * so the caller can append it to whatever was typed before.
 */
export function useDictation(onText: (t: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<SpeechRecognitionLike | null>(null);
  const cb = useRef(onText);
  useEffect(() => {
    cb.current = onText;
  }, [onText]);
  useEffect(() => {
    // Feature detection must run on the client after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(Boolean(getCtor()));
    return () => rec.current?.stop();
  }, []);

  const start = useCallback(() => {
    const C = getCtor();
    if (!C) return;
    setError(null);
    const r = new C();
    r.lang = navigator.language || "en-US";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      cb.current(t.trim());
    };
    r.onerror = (e) => setError(e.error === "not-allowed" ? "Microphone access was denied" : "Couldn't hear that — try again");
    r.onend = () => setListening(false);
    rec.current = r;
    r.start();
    setListening(true);
  }, []);
  const stop = useCallback(() => rec.current?.stop(), []);
  return { supported, listening, error, start, stop, toggle: listening ? stop : start };
}

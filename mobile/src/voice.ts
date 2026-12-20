import { useCallback, useRef, useState } from "react";
import * as Speech from "expo-speech";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";
import { pitchFor } from "./logic";

/** Listen once; calls onFinal with what the owner said. */
export function useListen(lang: string) {
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState("");
  const [error, setError] = useState<string | null>(null);
  const onFinal = useRef<((text: string) => void) | null>(null);

  useSpeechRecognitionEvent("start", () => setListening(true));
  useSpeechRecognitionEvent("end", () => setListening(false));
  useSpeechRecognitionEvent("result", (e) => {
    const text = e.results[0]?.transcript ?? "";
    setPartial(text);
    if (e.isFinal && text.trim()) {
      setPartial("");
      const cb = onFinal.current;
      onFinal.current = null;
      cb?.(text.trim());
    }
  });
  useSpeechRecognitionEvent("error", (e) => {
    setListening(false);
    if (e.error !== "no-speech" && e.error !== "aborted") setError(e.message || e.error);
  });

  const listen = useCallback(
    async (cb: (text: string) => void) => {
      setError(null);
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) {
        setError("Microphone permission is off. Turn it on in your phone's settings.");
        return;
      }
      Speech.stop();
      onFinal.current = cb;
      ExpoSpeechRecognitionModule.start({ lang, interimResults: true, continuous: false });
    },
    [lang],
  );

  const stop = useCallback(() => ExpoSpeechRecognitionModule.stop(), []);
  return { listening, partial, error, listen, stop };
}


/** Speak text aloud; resolves when done or stopped. */
export function say(text: string, opts: { speaker?: string; lang?: string } = {}): Promise<void> {
  return new Promise((resolve) => {
    if (!text.trim()) return resolve();
    Speech.speak(text, {
      language: opts.lang,
      pitch: opts.speaker ? pitchFor(opts.speaker) : 1,
      rate: 1.0,
      onDone: () => resolve(),
      onStopped: () => resolve(),
      onError: () => resolve(),
    });
  });
}

export const stopSpeaking = () => Speech.stop();

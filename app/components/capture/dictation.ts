"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

// Dictation with the browser's own speech recognition (Web Speech API). kooki gets only the words: the
// audio goes from the microphone to the browser, which may turn it into text on the device or send it to
// its maker's service (Chrome, Safari). When the browser can do it on the device, kooki asks for that.
// Not in TypeScript's DOM types yet.
type RecognitionResult = { readonly [index: number]: { transcript: string } };
type Recognition = {
  lang: string;
  interimResults: boolean;
  processLocally?: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type OnDevice = { langs: string[]; processLocally: true };
type RecognitionClass = {
  new (): Recognition;
  available?(options: OnDevice): Promise<string>;
  install?(options: OnDevice): Promise<boolean>;
};

function recognitionClass(): RecognitionClass | undefined {
  const w = window as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

// The person's own variety of the screen's language ("es-MX"), so accents and words fit.
export function speechLang(locale: string, languages: readonly string[]): string {
  return languages.find((lang) => lang.toLowerCase().startsWith(`${locale}-`)) ?? (locale === "es" ? "es-MX" : "en-US");
}

export type DictationNotice = "denied" | "nothing" | "failed";

function noticeFor(error: string): DictationNotice | null {
  if (error === "aborted") return null;
  if (error === "no-speech") return "nothing";
  return error === "not-allowed" || error === "service-not-allowed" || error === "audio-capture" ? "denied" : "failed";
}

// Whether this browser can do it on the device right now. If it could but doesn't have the language yet,
// it's asked to get it for the next time. Safari has no such question. Asked only on the person's tap and
// never in an automated browser: Chromium's headless shell crashes on it, and that would take the demo down.
async function onDevice(Recognizer: RecognitionClass, lang: string): Promise<boolean> {
  if (!Recognizer.available || navigator.webdriver) return false;
  const options: OnDevice = { langs: [lang], processLocally: true };
  try {
    const status = await Recognizer.available(options);
    if (status === "downloadable") void Recognizer.install?.(options).catch(() => undefined);
    return status === "available";
  } catch {
    return false;
  }
}

const never = () => () => undefined;

// `onWords` gets everything heard since start, again and again as it grows. It stops by itself when the
// person pauses; another tap adds more.
export function useDictation(locale: string, onWords: (words: string) => void) {
  const supported = useSyncExternalStore(never, () => recognitionClass() !== undefined, () => false);
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState<DictationNotice | null>(null);
  const current = useRef<Recognition | null>(null);

  // Drops whatever is still coming: the person typed, saved or left.
  const cancel = useCallback(() => {
    const recognition = current.current;
    if (!recognition) return;
    current.current = null;
    recognition.onresult = recognition.onerror = recognition.onend = null;
    recognition.abort();
    setListening(false);
  }, []);
  useEffect(() => cancel, [cancel]);

  function start() {
    const Recognizer = recognitionClass();
    if (!Recognizer || current.current) return;
    const recognition = new Recognizer();
    recognition.lang = speechLang(locale, navigator.languages);
    recognition.interimResults = true;
    recognition.onresult = ({ results }) => {
      const words = Array.from(results, (result) => result[0]?.transcript.trim() ?? "").filter(Boolean);
      onWords(words.join(" "));
    };
    recognition.onerror = ({ error }) => setNotice(noticeFor(error));
    const end = () => {
      if (current.current !== recognition) return;
      current.current = null;
      setListening(false);
    };
    recognition.onend = end;
    current.current = recognition;
    setNotice(null);
    const begin = () => {
      try {
        recognition.start();
        setListening(true);
      } catch {
        setNotice("failed");
        end();
      }
    };
    // Safari only starts inside the tap itself, so a browser without the question doesn't wait for it.
    if (!Recognizer.available) return begin();
    void onDevice(Recognizer, recognition.lang).then((local) => {
      // Cancelled (or stopped) meanwhile.
      if (current.current !== recognition) return;
      if (local) recognition.processLocally = true;
      begin();
    });
  }

  // Lets the browser finish the last words.
  const stop = () => current.current?.stop();

  return { supported, listening, notice, start, stop, cancel };
}

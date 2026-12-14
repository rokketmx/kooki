"use client";

import { useEffect, useRef } from "react";

// What the person was in the middle of when they changed the language: the same page opens again in the
// other one, and this puts it back. In memory only, for that one change; never stored.
const CHANGING = "kooki:language";
const carried = new Map<string, unknown>();

// LanguageSwitch calls it just before leaving: whatever is on screen hands over what it holds.
export function languageChanging(): void {
  carried.clear();
  window.dispatchEvent(new Event(CHANGING));
}

// `value`: what to hand over, or null when there's nothing to keep. `restore` gets it back once, on the
// page in the other language.
export function useCarried<T>(key: string, value: T | null, restore: (value: T) => void): void {
  const latest = useRef({ value, restore });
  useEffect(() => {
    latest.current = { value, restore };
  });
  useEffect(() => {
    if (carried.has(key)) {
      const kept = carried.get(key) as T;
      carried.delete(key);
      latest.current.restore(kept);
    }
    const handOver = () => {
      if (latest.current.value !== null) carried.set(key, latest.current.value);
    };
    window.addEventListener(CHANGING, handOver);
    return () => window.removeEventListener(CHANGING, handOver);
  }, [key]);
}

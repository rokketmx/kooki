"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { LearnedItem } from "@/lib/learning";
import { MEAL_SLOTS } from "@/lib/memory/schema";

const pad = (n: number) => String(n).padStart(2, "0");

// The sentences for one learning, from its value and evidence (numbers the code worked out, never model
// text). Shared by the proposal card and "Mi memoria".
export function useLearnedText() {
  const t = useTranslations("Learned");
  const format = useFormatter();

  // Only what the value holds, in the order of the day.
  function params(item: LearnedItem): Record<string, string | number> {
    switch (item.key) {
      case "push_hour":
        return { hour: `${pad(item.value ?? 0)}:00` };
      case "step_minutes":
        return { minutes: item.value ?? 0 };
      case "meal_times":
        return {
          times: format.list(MEAL_SLOTS.flatMap((slot) => (item.value?.[slot] ? [t(`slot.${slot}`, { time: item.value[slot] })] : []))),
        };
      case "followup_hours":
        return { contacts: format.list(Object.entries(item.value ?? {}).map(([name, hours]) => t("contact", { name, hours }))) };
      case "hint_weights":
        return {};
    }
  }

  return {
    title: (item: LearnedItem) => t(`title.${item.key}`),
    // What it is now; nothing once it was forgotten.
    value: (item: LearnedItem) => (item.value === null ? null : t(`value.${item.key}`, params(item))),
    question: (item: LearnedItem) =>
      item.key === "push_hour" || item.key === "step_minutes" || item.key === "meal_times" ? t(`question.${item.key}`, params(item)) : null,
    // The evidence line, or nothing when there is none left (forgotten).
    evidence: (item: LearnedItem) =>
      Object.keys(item.evidence).length === 0 ? null : t(`evidence.${item.key}`, { ...EMPTY_EVIDENCE, ...item.evidence }),
  };
}

// Every number an evidence sentence may name, so a missing one reads 0 instead of breaking the message.
const EMPTY_EVIDENCE = {
  events: 0,
  days: 0,
  shown: 0,
  accepted: 0,
  dismissed: 0,
  requested: 0,
  first_step_only: 0,
  meals: 0,
  followups: 0,
  contacts: 0,
};

import type { ReactNode } from "react";

// kooki's companion (USER-FLOWS I3c): a spark that reacts to relief, never to how much got done. It has
// three looks and no others: calm, received (something really was kept) and fog. It never looks sad and
// doesn't change with streaks, finished steps or days away. It doesn't move, so it looks the same with
// reduced motion. It's decoration: screen readers get the words next to it, never the drawing.
type Mood = "calm" | "received" | "fog";

const SPARK = "M50 4 Q62 38 96 50 Q62 62 50 96 Q38 62 4 50 Q38 38 50 4Z";
// Smaller, so the halo fits around it.
const HALOED_SPARK = "M50 10 Q61 39 90 50 Q61 61 50 90 Q39 61 10 50 Q39 39 50 10Z";

// Fixed colors, the sage of the app icon: the light body and dark face read on both light and dark screens.
const BODY = "#6ec4a7";
const EDGE = "#1e6b52";
const FACE = "#144a38";

function Eyes({ mood }: { mood: Mood }) {
  if (mood === "calm") {
    return (
      <>
        <circle cx="44" cy="48" r="3" fill={FACE} />
        <circle cx="56" cy="48" r="3" fill={FACE} />
      </>
    );
  }
  // Received: eyes that smile. Fog: eyes closed, at rest.
  const [left, right] = mood === "received" ? ["M41 49 Q44 44 47 49", "M53 49 Q56 44 59 49"] : ["M41 47 Q44 51 47 47", "M53 47 Q56 51 59 47"];
  return (
    <g fill="none" stroke={FACE} strokeWidth="3" strokeLinecap="round">
      <path d={left} />
      <path d={right} />
    </g>
  );
}

export function Companion({ mood, size = 32 }: { mood: Mood; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false" className="shrink-0">
      {mood === "fog" && <circle cx="50" cy="50" r="48" fill="var(--accent-soft)" />}
      {mood === "received" && <circle cx="50" cy="50" r="46" fill="none" stroke="var(--accent-line)" strokeWidth="5" />}
      <path d={mood === "received" ? HALOED_SPARK : SPARK} fill={BODY} stroke={EDGE} strokeWidth="3" strokeLinejoin="round" />
      <Eyes mood={mood} />
      <path d="M45 54 Q50 59 55 54" fill="none" stroke={FACE} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// One of the companion's short sentences, with the companion beside it.
export function CompanionSays({ mood, children, className = "" }: { mood: Mood; children: ReactNode; className?: string }) {
  return (
    <p className={`flex items-center gap-2 text-lg ${className}`}>
      <Companion mood={mood} />
      <span>{children}</span>
    </p>
  );
}

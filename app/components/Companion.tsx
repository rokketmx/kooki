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

// Drawn large for its body: at the 32 px it's shown at, smaller features blur into a dot.
function Eyes({ mood }: { mood: Mood }) {
  if (mood === "calm") {
    return (
      <>
        <circle cx="38" cy="46" r="5.5" fill={FACE} />
        <circle cx="62" cy="46" r="5.5" fill={FACE} />
      </>
    );
  }
  // Received: eyes that smile. Fog: eyes closed, at rest.
  const [left, right] = mood === "received" ? ["M32 48 Q38 39 44 48", "M56 48 Q62 39 68 48"] : ["M32 44 Q38 52 44 44", "M56 44 Q62 52 68 44"];
  return (
    <g fill="none" stroke={FACE} strokeWidth="5" strokeLinecap="round">
      <path d={left} />
      <path d={right} />
    </g>
  );
}

export function Companion({ mood }: { mood: Mood }) {
  return (
    <svg width="32" height="32" viewBox="0 0 100 100" aria-hidden="true" focusable="false" className="shrink-0">
      {mood === "fog" && <circle cx="50" cy="50" r="48" fill="var(--accent-soft)" />}
      {mood === "received" && <circle cx="50" cy="50" r="46" fill="none" stroke="var(--accent-line)" strokeWidth="5" />}
      <path d={mood === "received" ? HALOED_SPARK : SPARK} fill={BODY} stroke={EDGE} strokeWidth="3" strokeLinejoin="round" />
      <Eyes mood={mood} />
      <path d="M41 57 Q50 67 59 57" fill="none" stroke={FACE} strokeWidth="5" strokeLinecap="round" />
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

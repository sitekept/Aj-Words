import { cx } from "@/components/ui";

export type MascotMood = "neutral" | "happy" | "oops";

interface MascotProps {
  mood?: MascotMood;
  className?: string;
  /** Rendered size in px (the SVG is square). */
  size?: number;
}

/**
 * Mila, the speech-bubble mascot. Decorative only (`aria-hidden`): every
 * message it accompanies is already in the text next to it. Shown at key
 * moments only — greeting, the review button, a quiz verdict — so the app
 * stays playful without turning childish.
 */
export function Mascot({ mood = "neutral", className, size = 56 }: MascotProps) {
  return (
    <svg
      className={cx("mascot", `mascot-${mood}`, className)}
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M10 12h44a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H30l-12 10v-10h-8a6 6 0 0 1-6-6V18a6 6 0 0 1 6-6z"
        fill={mood === "happy" ? "#00B37E" : "#FF5A36"}
      />
      {mood === "happy" ? (
        <>
          <path
            d="M18 29q5-6 10 0M36 29q5-6 10 0"
            fill="none"
            stroke="#FFFFFF"
            strokeLinecap="round"
            strokeWidth="3.2"
          />
          <path d="M24 35q8 10 16 0z" fill="#FFFFFF" />
        </>
      ) : (
        <>
          <circle cx="24" cy="28" r="5.5" fill="#FFFFFF" />
          <circle cx="40" cy="28" r="5.5" fill="#FFFFFF" />
          <circle cx={mood === "oops" ? 24 : 25} cy={mood === "oops" ? 27 : 29} r="2.6" fill="#1D1D1F" />
          <circle cx={mood === "oops" ? 40 : 41} cy={mood === "oops" ? 27 : 29} r="2.6" fill="#1D1D1F" />
          {mood === "oops" ? (
            <ellipse cx="32" cy="39.5" rx="3.6" ry="4" fill="#FFFFFF" />
          ) : (
            <path
              d="M26 38q6 5 12 0"
              fill="none"
              stroke="#FFFFFF"
              strokeLinecap="round"
              strokeWidth="3"
            />
          )}
        </>
      )}
    </svg>
  );
}

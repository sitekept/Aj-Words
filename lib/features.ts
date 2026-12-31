// What is switched on in this build. Pure apart from the build-time constants
// below, so it is testable under `node --test`.
//
// Everything of docs/superpowers/specs/2026-12-31-mila-ia-design.md that a
// student can see sits behind NEXT_ENABLED. Off (the default; next.config.ts
// turns it on for the production deployment), the French page keeps the same
// texts, the same DOM and the same pixels.

export type CoachMode = "off" | "mock" | "live";

export const isNextEnabled = (value: string | undefined): boolean => value === "1";

/** Anything but the two exact words is « off »: the coach never opens by accident. */
export const parseCoachMode = (value: string | undefined, nextEnabled: boolean): CoachMode =>
  nextEnabled && (value === "mock" || value === "live") ? value : "off";

// Literal member access, so Next inlines the values at build time.
export const NEXT_ENABLED = isNextEnabled(process.env.NEXT_PUBLIC_MILA_NEXT);
export const COACH_MODE: CoachMode = parseCoachMode(
  process.env.NEXT_PUBLIC_MILA_AI,
  NEXT_ENABLED
);

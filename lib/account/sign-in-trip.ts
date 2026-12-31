// What a sign-in must not lose when it reloads the page. A first sign-in may
// give the device to another account, or join two progresses: the page then
// starts again on the new data (lib/account/controller.ts), and it must still
// count the sign-in and take up the series that was on screen. Pure: the notes
// are kept in the tab's own storage by lib/account/useSignInTrip.ts.

import type { QuizMode } from "@/types/vocabulary";
import { isQuizMode } from "../quiz-modes.ts";
import type { AccountStatus } from "./controller.ts";

/** Never sent, and gone with the tab. */
export const TRIP_KEY = "mila.account.trip";

export type TripExercise = { kind: "daily" } | { kind: "list"; listId: string; mode: QuizMode };

export interface Trip {
  /** The series on screen when Google's window opened. */
  exercise: TripExercise | null;
  /** Already counted: the question of a first sign-in comes before the reload. */
  counted: boolean;
}

export interface TripStep {
  trip: Trip | null;
  /** Google said yes: to count, once. */
  login: boolean;
  /** To take up again: the page was reloaded meanwhile. */
  resume: TripExercise | null;
}

/** `here`: the sign-in started in this very page, whose exercise is still there. */
export const nextTrip = (
  trip: Trip | null,
  status: AccountStatus,
  { here, exercise }: { here: boolean; exercise: TripExercise | null }
): TripStep => {
  switch (status) {
    case "signing-in":
      return { trip: { exercise, counted: false }, login: false, resume: null };
    case "asking":
      return {
        trip: trip && { ...trip, counted: true },
        login: Boolean(trip && !trip.counted),
        resume: null
      };
    case "starting":
    case "signed-in":
      return {
        trip: null,
        login: Boolean(trip && !trip.counted),
        resume: here ? null : trip?.exercise ?? null
      };
    default:
      return { trip: null, login: false, resume: null };
  }
};

const exerciseFrom = (value: unknown): TripExercise | null => {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const { kind, listId, mode } = value as Record<string, unknown>;
  if (kind === "daily") {
    return { kind };
  }
  return kind === "list" && typeof listId === "string" && isQuizMode(mode)
    ? { kind, listId, mode }
    : null;
};

export const parseTrip = (raw: string | null): Trip | null => {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    if (typeof value !== "object" || value === null) {
      return null;
    }
    const { exercise, counted } = value as Record<string, unknown>;
    return { exercise: exerciseFrom(exercise), counted: counted === true };
  } catch {
    return null;
  }
};

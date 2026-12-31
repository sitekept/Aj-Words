"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AccountStatus } from "@/lib/account/controller";
import { TRIP_KEY, nextTrip, parseTrip, type Trip, type TripExercise } from "@/lib/account/sign-in-trip";

const keep = (trip: Trip | null) => {
  try {
    if (trip) {
      window.sessionStorage.setItem(TRIP_KEY, JSON.stringify(trip));
    } else {
      window.sessionStorage.removeItem(TRIP_KEY);
    }
  } catch {
    // Storage blocked: a sign-in that reloads then starts on the library.
  }
};

const kept = (): Trip | null => {
  try {
    return parseTrip(window.sessionStorage.getItem(TRIP_KEY));
  } catch {
    return null;
  }
};

/**
 * Counts a sign-in once and says which series to take up when it reloaded the
 * page (lib/account/sign-in-trip.ts). Inert while the account is « off ».
 */
export const useSignInTrip = ({
  status,
  exercise,
  onLogin
}: {
  status: AccountStatus;
  /** The series on screen now. */
  exercise: TripExercise | null;
  onLogin: () => void;
}): { resume: TripExercise | null; resumed: () => void } => {
  const [resume, setResume] = useState<TripExercise | null>(null);
  const here = useRef(false);
  const latest = useRef({ exercise, onLogin });
  useEffect(() => {
    latest.current = { exercise, onLogin };
  });

  useEffect(() => {
    if (status === "off") {
      return;
    }
    here.current ||= status === "signing-in";
    const step = nextTrip(kept(), status, {
      here: here.current,
      exercise: latest.current.exercise
    });
    keep(step.trip);
    if (step.login) {
      latest.current.onLogin();
    }
    if (step.resume) {
      setResume(step.resume);
    }
  }, [status]);

  const resumed = useCallback(() => setResume(null), []);
  return { resume, resumed };
};

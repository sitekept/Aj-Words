"use client";

// The browser side of lib/account/study-clock.ts: when an exercise is really
// on screen. Gives the time to the account (`onTime`) and tells Google
// Analytics when studying starts and ends (lib/track.ts).
//
// With NEXT_ENABLED off, the hook is inert: no listener, nothing counted.

import { useCallback, useEffect, useRef, useState } from "react";
import { createStudyClock } from "@/lib/account/study-clock";
import { NEXT_ENABLED } from "@/lib/features";
import { track } from "@/lib/track";

/** Without a press, a key or a scroll for this long, the student is elsewhere. */
export const IDLE_MS = 2 * 60_000;
/** An exam question is worked out on paper. */
export const EXAM_IDLE_MS = 5 * 60_000;

const SIGNS_OF_LIFE = ["pointerdown", "pointermove", "keydown", "scroll"] as const;

interface StudyTimeOptions {
  /** An exercise is open. */
  studying: boolean;
  idleMs: number;
  onTime(seconds: number): void;
}

/** Returns `settle`: hands over the time counted so far (before a series is recorded). */
export const useStudyTime = ({ studying, idleMs, onTime }: StudyTimeOptions): (() => void) => {
  const [clock] = useState(createStudyClock);
  const onTimeRef = useRef(onTime);
  /** Seconds since `session_start`; null while none is open. */
  const session = useRef<number | null>(null);

  useEffect(() => {
    onTimeRef.current = onTime;
  });

  const settle = useCallback(() => {
    if (!NEXT_ENABLED) {
      return;
    }
    clock.touch(Date.now());
    const seconds = clock.take();
    if (seconds > 0) {
      session.current = (session.current ?? 0) + seconds;
      onTimeRef.current(seconds);
    }
  }, [clock]);

  useEffect(() => {
    if (!NEXT_ENABLED || !studying) {
      return;
    }
    const begin = () => {
      clock.start(Date.now(), idleMs);
      if (session.current === null) {
        session.current = 0;
        track({ name: "session_start" });
      }
    };
    const end = () => {
      clock.stop(Date.now());
      settle();
    };
    const onVisibility = () => (document.visibilityState === "hidden" ? end() : begin());
    const onLife = () => clock.touch(Date.now());

    if (document.visibilityState !== "hidden") {
      begin();
    }
    // Capture: the time must be recorded before the account, which listens to
    // the same events, sends the day.
    window.addEventListener("visibilitychange", onVisibility, true);
    window.addEventListener("pagehide", end, true);
    window.addEventListener("pageshow", onVisibility);
    SIGNS_OF_LIFE.forEach((name) =>
      window.addEventListener(name, onLife, { capture: true, passive: true })
    );
    return () => {
      window.removeEventListener("visibilitychange", onVisibility, true);
      window.removeEventListener("pagehide", end, true);
      window.removeEventListener("pageshow", onVisibility);
      SIGNS_OF_LIFE.forEach((name) => window.removeEventListener(name, onLife, true));
      end();
    };
  }, [studying, idleMs, clock, settle]);

  // Leaving the page ends the session, whatever is on screen. Not captured,
  // so it comes after the exercise's own last seconds.
  useEffect(() => {
    if (!NEXT_ENABLED) {
      return;
    }
    const close = () => {
      if (session.current !== null) {
        track({ name: "session_end", seconds: session.current });
        session.current = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        close();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", close);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", close);
    };
  }, []);

  return settle;
};

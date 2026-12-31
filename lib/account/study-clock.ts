// The time spent studying, for the day's total (lib/account/day-counter.ts).
// Pure: the caller gives the time of each event (lib/account/useStudyTime.ts).
//
// An estimate, on purpose: a gap between two signs of life counts for `idleMs`
// at most, so a phone left open on a question does not count for hours.

export interface StudyClock {
  /** An exercise is on screen from `now` on. */
  start(now: number, idleMs: number): void;
  /** A press, a key, a scroll. */
  touch(now: number): void;
  /** The exercise left the screen. */
  stop(now: number): void;
  /** Whole seconds counted since the last call; the rest stays for the next. */
  take(): number;
}

export const createStudyClock = (): StudyClock => {
  let counted = 0;
  let last: number | null = null;
  let idle = 0;

  const touch = (now: number) => {
    if (last !== null) {
      counted += Math.min(idle, Math.max(0, now - last));
      last = now;
    }
  };

  return {
    start(now, idleMs) {
      touch(now);
      last = now;
      idle = idleMs;
    },
    touch,
    stop(now) {
      touch(now);
      last = null;
    },
    take() {
      const seconds = Math.floor(counted / 1000);
      counted -= seconds * 1000;
      return seconds;
    }
  };
};

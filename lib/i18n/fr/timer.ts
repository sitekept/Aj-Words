// The polite live region of a timed run (lib/exam-timer.ts
// `timerAnnouncement`): it speaks only twice, at the last minute and at
// time-up.

export const timer = {
  timeUp: "Temps écoulé.",
  lastMinute: "Il reste moins d’une minute."
};

export type TimerMessages = typeof timer;

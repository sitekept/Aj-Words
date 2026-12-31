// Texts of the session of the day: its card at the top of the library
// (components/daily/DailyCard.tsx) and its end (components/daily/DailyEnd.tsx).
// Never a pending total, never « 1 sur 3 », never a word about a missed day.
// Conventions: docs/hebrew-version/i18n-api.md.

const cardCount = (count: number) => `${count} ${count <= 1 ? "carte" : "cartes"}`;

const series = (toReview: number, newCards: number, minutes: number) => {
  const fresh = `${newCards} ${newCards <= 1 ? "nouvelle" : "nouvelles"}`;
  const cards = !toReview
    ? `${fresh} ${newCards <= 1 ? "carte" : "cartes"}`
    : newCards
      ? `${cardCount(toReview)} à reprendre et ${fresh}`
      : `${cardCount(toReview)} à reprendre`;
  return `${cards}, environ ${minutes} min.`;
};

export const daily = {
  title: "Ta séance du jour",
  /** Several subjects and no history: each subject is a button that starts. */
  ask: "Quelle matière aujourd’hui\u00a0?",
  /** Under the subject. */
  size: (cards: number, minutes: number) => `${cardCount(cards)} · environ ${minutes} min`,
  /** A session left halfway: what is left of it. */
  left: (cards: number, minutes: number) =>
    `Encore ${cardCount(cards)} · environ ${minutes} min`,
  /** The exam plan needs more than one series today (`count` >= 2). */
  series: (count: number) =>
    `${count} petites séries aujourd’hui. Si tu en fais moins, ton plan s’adapte.`,
  start: "Commencer",
  resume: "Reprendre",
  /** No card to ask today in this subject. */
  empty: "Rien à revoir aujourd’hui dans cette matière.",
  done: {
    title: "C’est fait pour aujourd’hui",
    text: "À demain, ou continue si tu veux.",
    /** Nothing more to offer today. */
    rest: "À demain\u00a0!",
    /** The plan holds another series today. */
    plan: "Si tu as encore 5 min, une autre petite série fait avancer ton plan."
  },
  more: (count: number) => `Encore ${count}`,
  end: {
    /** The screen, above its title. */
    eyebrow: "Séance du jour",
    /** Label of the ✕ button. */
    quit: "Quitter l’exercice",
    /** Followed by the card. */
    recovered: "Tu avais raté cette carte. Aujourd’hui, tu l’as réussie.",
    discovered: (count: number) =>
      count <= 1 ? "Tu as découvert 1 nouvelle carte." : `Tu as découvert ${count} nouvelles cartes.`,
    reviewed: (count: number) => `Tu as revu ${cardCount(count)}.`,
    tomorrow: (toReview: number, newCards: number, minutes: number) =>
      `Demain\u00a0: ${series(toReview, newCards, minutes)}`,
    /** The plan holds several series tomorrow: these are the cards of the first. */
    tomorrowFirst: (toReview: number, newCards: number, minutes: number) =>
      `Demain, première série\u00a0: ${series(toReview, newCards, minutes)}`,
    examTomorrow: "Demain, c’est ton examen. Bonne chance\u00a0!",
    finish: "Terminer"
  }
};

export type DailyMessages = typeof daily;

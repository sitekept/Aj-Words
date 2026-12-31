// Hebrew of lib/i18n/fr/daily.ts — the session of the day. « Séance » is
// « תרגול », « série » « סבב », « carte » « כרטיסייה » (feminine), « plan »
// « תוכנית » (feminine). Neutral plural.

import type { DailyMessages } from "../fr/daily.ts";

const cardCount = (count: number) => (count === 1 ? "כרטיסייה אחת" : `${count} כרטיסיות`);
const minuteCount = (minutes: number) => (minutes === 1 ? "דקה אחת" : `${minutes} דקות`);

const series = (toReview: number, newCards: number, minutes: number) => {
  const cards = !toReview
    ? newCards === 1
      ? "כרטיסייה חדשה אחת"
      : `${newCards} כרטיסיות חדשות`
    : newCards
      ? `${cardCount(toReview)} לחזרה ו-${newCards === 1 ? "1 חדשה" : `${newCards} חדשות`}`
      : `${cardCount(toReview)} לחזרה`;
  return `${cards}, בערך ${minuteCount(minutes)}.`;
};

export const daily = {
  title: "התרגול היומי שלכם",
  ask: "מה רוצים לתרגל היום?",
  size: (cards: number, minutes: number) => `${cardCount(cards)} · בערך ${minuteCount(minutes)}`,
  left: (cards: number, minutes: number) =>
    `עוד ${cardCount(cards)} · בערך ${minuteCount(minutes)}`,
  series: (count: number) =>
    `${count} סבבים קצרים היום. אם תעשו פחות, התוכנית תתעדכן בהתאם.`,
  start: "התחלה",
  resume: "המשך",
  empty: "אין היום כרטיסיות לחזרה בנושא הזה.",
  done: {
    title: "סיימתם להיום",
    text: "נתראה מחר, ואפשר גם להמשיך עכשיו.",
    rest: "נתראה מחר!",
    plan: "אם יש לכם עוד 5 דקות, סבב קצר נוסף יקדם את התוכנית שלכם."
  },
  more: (count: number) => `עוד ${count}`,
  end: {
    eyebrow: "התרגול היומי",
    quit: "יציאה מהתרגול",
    recovered: "בעבר טעיתם בכרטיסייה הזו. היום עניתם נכון.",
    discovered: (count: number) =>
      count === 1 ? "הכרתם כרטיסייה חדשה אחת." : `הכרתם ${count} כרטיסיות חדשות.`,
    reviewed: (count: number) => `חזרתם על ${cardCount(count)}.`,
    tomorrow: (toReview: number, newCards: number, minutes: number) =>
      `מחר: ${series(toReview, newCards, minutes)}`,
    tomorrowFirst: (toReview: number, newCards: number, minutes: number) =>
      `מחר, בסבב הראשון: ${series(toReview, newCards, minutes)}`,
    examTomorrow: "המבחן שלכם מחר. בהצלחה!",
    finish: "סיום"
  }
} satisfies DailyMessages;

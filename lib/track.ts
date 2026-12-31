// Google Analytics, for the maintainer's audience figures (the « Audience »
// part of /tableau). Nothing personal can leave: an event is one of the shapes
// below, made of closed choices and bounded numbers, and `toHit` rebuilds it
// field by field, so a name, an address, an account id or a student's text has
// no place to go.
//
// Inert unless the new features are on AND the page is on the production
// domain: previews, dev and tests load nothing. Firebase is only reached by
// import(), after the app has opened (`startTracking`).

import type { Analytics } from "firebase/analytics";
import { FIREBASE_CONFIG } from "./account/firebase-config.ts";
import { stripUrlForAnalytics } from "./analytics.ts";
import { isLibraryChoice, type LibraryChoice } from "./exam-choice.ts";
import { NEXT_ENABLED } from "./features.ts";
import { isQuizMode } from "./quiz-modes.ts";
import type { UsageFormat } from "./usage-events.ts";

export const TRACKED_HOST = "aj-words.vercel.app";

declare const trackedList: unique symbol;
/** A list id that may be sent: only `toTrackedList` makes one. */
export type TrackedList = string & { readonly [trackedList]: true };

const LOCAL_LIST = "local" as TrackedList;
const LIST_ID = /^[a-z0-9][a-z0-9:-]{0,79}$/i;

/** The id of a bundled list or paper; anything a student made is « local ». */
export const toTrackedList = (listId: string, isBundled: boolean): TrackedList =>
  isBundled && LIST_ID.test(listId) ? (listId as TrackedList) : LOCAL_LIST;

export type TrackEvent =
  | { name: "list_open"; family: LibraryChoice; list: TrackedList }
  /** The student starts studying in this visit. */
  | { name: "session_start" }
  | { name: "session_end"; seconds: number }
  | { name: "exercise_done"; format: UsageFormat; family: LibraryChoice; list: TrackedList }
  | { name: "login" }
  /** With or without the AI: see lib/features.ts for the modes. */
  | { name: "coach_open"; source: "list" | "mock" | "live" }
  | { name: "plan_created"; family: LibraryChoice; daysLeft: number; minutes: 5 | 10 | 20 }
  | { name: "daily_done"; cards: number; withPlan: boolean }
  | { name: "push_accepted"; hour: number };

export type TrackName = TrackEvent["name"];

/**
 * The name sent. Google keeps `session_start` for its own event (one per visit)
 * and refuses or mixes up another one: ours are about studying.
 */
export const SENT_NAMES: Readonly<Record<TrackName, string>> = {
  list_open: "list_open",
  session_start: "study_start",
  session_end: "study_end",
  exercise_done: "exercise_done",
  login: "login",
  coach_open: "coach_open",
  plan_created: "plan_created",
  daily_done: "daily_done",
  push_accepted: "push_accepted"
};

export interface Hit {
  name: string;
  params: Record<string, string | number>;
}

const whole = (value: number, max: number): number =>
  Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value))) : 0;
const family = (value: unknown): string => (isLibraryChoice(value) ? value : "perso");
const listId = (value: unknown): string =>
  typeof value === "string" && LIST_ID.test(value) ? value : LOCAL_LIST;
const format = (value: unknown): string =>
  value === "flashcards" || value === "mock" || isQuizMode(value) ? value : "other";

const paramsOf = (event: TrackEvent): Hit["params"] => {
  switch (event.name) {
    case "list_open":
      return { family: family(event.family), list: listId(event.list) };
    case "session_end":
      return { seconds: whole(event.seconds, 86_400) };
    case "exercise_done":
      return {
        format: format(event.format),
        family: family(event.family),
        list: listId(event.list)
      };
    case "coach_open":
      return { source: ["list", "mock", "live"].includes(event.source) ? event.source : "other" };
    case "plan_created":
      return {
        family: family(event.family),
        days_left: whole(event.daysLeft, 400),
        minutes: whole(event.minutes, 60)
      };
    case "daily_done":
      return { cards: whole(event.cards, 200), with_plan: event.withPlan === true ? 1 : 0 };
    case "push_accepted":
      return { hour: whole(event.hour, 23) };
    default:
      return {};
  }
};

/** What is sent for an event: known fields only, each checked again. */
export const toHit = (event: TrackEvent): Hit => ({
  name: SENT_NAMES[event.name],
  params: paramsOf(event)
});

/** Origin and path of an address, nothing else; "" when it is not one. */
export const cleanAddress = (raw: string): string => {
  const clean = stripUrlForAnalytics(raw);
  return /^https?:\/\/[^?#]*$/.test(clean) ? clean : "";
};

export const canTrack = (nextEnabled: boolean, hostname: string): boolean =>
  nextEnabled && hostname === TRACKED_HOST;

/** Everything about advertising refused; only the audience cookies remain. */
export const CONSENT = {
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  personalization_storage: "denied",
  analytics_storage: "granted"
} as const;

/** Set once for the whole visit: every hit then carries this address. */
export const analyticsConfig = (address: string, referrer: string) => ({
  page_location: cleanAddress(address),
  page_referrer: cleanAddress(referrer),
  page_title: "Mila",
  allow_google_signals: false,
  allow_ad_personalization_signals: false
});

type HistoryMethods = Pick<History, "pushState" | "replaceState">;

/**
 * Google's script replaces these two functions to send a page view, with the
 * full new address, each time the page rewrites it (Mila writes `?list=…`).
 * Its replacement is ignored; the app keeps calling the functions in place.
 */
export const keepHistoryPrivate = (history: HistoryMethods): void => {
  for (const name of ["pushState", "replaceState"] as const) {
    const current = history[name];
    Object.defineProperty(history, name, {
      configurable: true,
      enumerable: true,
      get: () => current,
      set: () => undefined
    });
  }
};

const MAX_WAITING = 30;
/** Leaves the opening of the app alone: its own files and first paint first. */
const START_DELAY_MS = 3000;

let started = false;
let failed = false;
let waiting: Hit[] = [];
let send: ((hit: Hit) => void) | null = null;

const isActive = (): boolean =>
  typeof window !== "undefined" && canTrack(NEXT_ENABLED, window.location.hostname);

const load = async (): Promise<void> => {
  const [{ getApp, getApps, initializeApp }, analyticsModule] = await Promise.all([
    import("firebase/app"),
    import("firebase/analytics")
  ]);
  const { initializeAnalytics, isSupported, logEvent, setConsent } = analyticsModule;
  if (!(await isSupported())) {
    throw new Error("analytics-unsupported");
  }

  const app = getApps().some(({ name }) => name === "[DEFAULT]")
    ? getApp()
    : initializeApp(FIREBASE_CONFIG);
  // Both before the script is asked for, so its very first hit obeys them.
  setConsent(CONSENT);
  keepHistoryPrivate(window.history);
  const config = analyticsConfig(window.location.href, document.referrer);
  const analytics: Analytics = initializeAnalytics(app, { config });

  send = ({ name, params }) =>
    logEvent(analytics, name as string, {
      ...params,
      page_location: config.page_location,
      page_referrer: config.page_referrer
    });
  waiting.forEach(send);
  waiting = [];
};

/** Call once, when the app is open. Safe to call again; never throws. */
export const startTracking = (): void => {
  if (started || !isActive()) {
    return;
  }
  started = true;
  window.setTimeout(() => {
    load().catch(() => {
      // Blocked or offline: Mila works the same, the figures miss a visit.
      failed = true;
      waiting = [];
    });
  }, START_DELAY_MS);
};

/** Records an event; kept in memory until Analytics is there. Never throws. */
export const track = (event: TrackEvent): void => {
  if (failed || !isActive()) {
    return;
  }
  const hit = toHit(event);
  if (send) {
    try {
      send(hit);
    } catch {
      // Never the student's problem.
    }
    return;
  }
  waiting = [...waiting, hit].slice(-MAX_WAITING);
};

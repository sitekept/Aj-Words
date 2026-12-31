// The daily reminder on this device: when to offer it, whether this browser can
// show it, and the steps to turn it on, change it or stop it. Pure: the
// browser, Firebase and the account are injected (components/reminders/).
//
// Nothing here sends anything: the device only leaves its address, its hour and
// its time zone in the account; scripts/send-daily.mjs does the rest.

import type { DeviceDoc } from "./account/model.ts";
import type { Locale } from "./locale.ts";

// ------------------------------------------------------------------ the hour

/** The bounds firestore.rules accepts. */
export const FIRST_HOUR = 9;
export const LAST_HOUR = 21;
export const DEFAULT_HOUR = 18;
export const REMINDER_HOURS: readonly number[] = Array.from(
  { length: LAST_HOUR - FIRST_HOUR + 1 },
  (_, index) => FIRST_HOUR + index
);

export const isReminderHour = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= FIRST_HOUR && (value as number) <= LAST_HOUR;

/**
 * The IANA zone of the device. A browser that hides it gives the offset of the
 * day instead (« Etc/GMT-2 » is UTC+2: the sign of these names is reversed).
 */
export const timeZoneOf = (zone: string | undefined, offsetMinutes: number): string => {
  if (zone && zone.length <= 64) {
    return zone;
  }
  const hours = Math.round(offsetMinutes / 60);
  return hours === 0 ? "Etc/GMT" : `Etc/GMT${hours > 0 ? "+" : "-"}${Math.abs(hours)}`;
};

// ------------------------------------------------------------- this browser

export type ReminderSupport =
  | "ready"
  /** iPhone or iPad, in a browser tab: only the app on the home screen can. */
  | "install"
  /** iPhone or iPad before iOS 16.4. */
  | "old-ios"
  | "unsupported";

export interface BrowserFacts {
  userAgent: string;
  maxTouchPoints: number;
  /** Opened from the home screen. */
  installed: boolean;
  /** Service worker, push and notifications are all there. */
  hasPush: boolean;
}

/** An iPad says « Macintosh »; only its touch screen tells it from a Mac. */
const isApplePhone = ({ userAgent, maxTouchPoints }: BrowserFacts): boolean =>
  /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);

/** Unreadable: taken for a recent one, so the way to install is shown. */
const isOldIos = (userAgent: string): boolean => {
  const [, major, minor] = userAgent.match(/(?: OS |Version\/)(\d+)[._](\d+)/) ?? [];
  return major !== undefined && Number(major) * 100 + Number(minor) < 1604;
};

export const reminderSupport = (facts: BrowserFacts): ReminderSupport => {
  if (isApplePhone(facts)) {
    if (isOldIos(facts.userAgent)) {
      return "old-ios";
    }
    if (!facts.installed) {
      return "install";
    }
  }
  return facts.hasPush ? "ready" : "unsupported";
};

/** Safari itself, not another browser of the iPhone: the first step is done. */
export const isSafari = (userAgent: string): boolean =>
  /Safari\//.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|Chrome\//.test(userAgent);

// ------------------------------------------------------------ what is stored

/**
 * Under the `mila.daily` prefix on purpose: lib/account/device-data.ts sets
 * these keys aside with the rest when another account takes the phone.
 */
export const REMINDER_STORAGE_KEY = "mila.daily.reminder";

export interface ReminderState {
  on: boolean;
  hour: number;
  /** Not offered again before (epoch ms). */
  snoozedUntil: number;
  /** Offers shown since the last answer, and the local day of the last one. */
  offers: number;
  offeredOn: string;
  /** What the account holds for this device; null once signed out. */
  saved: { at: number; tz: string; locale: Locale } | null;
}

export const NO_REMINDER: ReminderState = {
  on: false,
  hour: DEFAULT_HOUR,
  snoozedUntil: 0,
  offers: 0,
  offeredOn: "",
  saved: null
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;

export const parseReminder = (raw: string | null): ReminderState => {
  let value: unknown;
  try {
    value = JSON.parse(raw ?? "null");
  } catch {
    value = null;
  }
  if (!isRecord(value)) {
    return NO_REMINDER;
  }
  const { saved } = value;
  return {
    on: value.on === true,
    hour: isReminderHour(value.hour) ? value.hour : DEFAULT_HOUR,
    snoozedUntil: count(value.snoozedUntil),
    offers: count(value.offers),
    offeredOn: typeof value.offeredOn === "string" ? value.offeredOn : "",
    saved:
      isRecord(saved) &&
      typeof saved.tz === "string" &&
      (saved.locale === "fr" || saved.locale === "he")
        ? { at: count(saved.at), tz: saved.tz, locale: saved.locale }
        : null
  };
};

// ------------------------------------------------------------ when to offer

const DAY_MS = 24 * 60 * 60 * 1000;
/** After an answer, whatever it was. The profile always has the setting. */
export const SNOOZE_DAYS = 60;
/** Left without an answer this many times, it counts as « Pas maintenant ». */
export const MAX_IGNORED_OFFERS = 3;

export const shouldOffer = (
  state: ReminderState,
  context: {
    support: ReminderSupport;
    /** The browser's own answer; "default" when it was never asked. */
    permission: NotificationPermission;
    now: number;
    today: string;
  }
): boolean =>
  !state.on &&
  context.now >= state.snoozedUntil &&
  state.offeredOn !== context.today &&
  (context.support === "install" ||
    (context.support === "ready" && context.permission !== "denied"));

export const snooze = (state: ReminderState, now: number): ReminderState => ({
  ...state,
  offers: 0,
  snoozedUntil: now + SNOOZE_DAYS * DAY_MS
});

/** The offer is on screen. */
export const markOffered = (state: ReminderState, now: number, today: string): ReminderState => {
  const offers = state.offers + 1;
  const next = { ...state, offers, offeredOn: today };
  return offers >= MAX_IGNORED_OFFERS ? snooze(next, now) : next;
};

// ------------------------------------------------------- on, changed, stopped

export interface ReminderDeps {
  /** The browser's question. Called first and at once: it needs the press. */
  askPermission(): Promise<NotificationPermission>;
  /** This device's address for the push service. */
  register(): Promise<string>;
  unregister(): Promise<void>;
  /** `saveDevice` of useAccount: false when the account did not take it. */
  save(device: Omit<DeviceDoc, "updatedAt"> | null): Promise<boolean>;
  timeZone(): string;
  now(): number;
}

export type ReminderResult =
  | { status: "on"; state: ReminderState }
  /** The browser refuses: only its own settings can change that. */
  | { status: "denied" }
  /** Its question was closed without an answer. */
  | { status: "dismissed" }
  | { status: "failed" };

/** « On » is only said once the account holds the reminder. */
const keepReminder = async (
  deps: ReminderDeps,
  state: ReminderState,
  hour: number,
  locale: Locale
): Promise<ReminderResult> => {
  try {
    const token = await deps.register();
    const tz = deps.timeZone();
    if (!(await deps.save({ token, tz, hour, locale }))) {
      return { status: "failed" };
    }
    return {
      status: "on",
      state: { ...state, on: true, hour, offers: 0, saved: { at: deps.now(), tz, locale } }
    };
  } catch {
    return { status: "failed" };
  }
};

/** Turns the reminder on or changes its hour. Call it from the press itself. */
export const enableReminder = async (
  deps: ReminderDeps,
  state: ReminderState,
  hour: number,
  locale: Locale
): Promise<ReminderResult> => {
  let permission: NotificationPermission;
  try {
    permission = await deps.askPermission();
  } catch {
    return { status: "failed" };
  }
  if (permission !== "granted") {
    return { status: permission === "denied" ? "denied" : "dismissed" };
  }
  return keepReminder(deps, state, hour, locale);
};

/** The new state, or null when the account could not be told: still on. */
export const stopReminder = async (
  deps: ReminderDeps,
  state: ReminderState
): Promise<ReminderState | null> => {
  if (!(await deps.save(null).catch(() => false))) {
    return null;
  }
  // Without the account's copy nothing can be sent any more; this only tidies.
  await deps.unregister().catch(() => undefined);
  return { ...state, on: false, saved: null };
};

/** Firebase renews its own registration at this pace too. */
const REFRESH_DAYS = 7;

/**
 * Puts the account's copy right, in silence, when the app opens: an address
 * that changed, another time zone or language, a sign-in after a sign-out
 * (which deletes the copy), a permission withdrawn in the browser. Null when
 * there is nothing to do, or when it failed: the next visit tries again.
 */
export const refreshReminder = async (
  deps: ReminderDeps,
  state: ReminderState,
  permission: NotificationPermission,
  locale: Locale
): Promise<ReminderState | null> => {
  if (!state.on) {
    return null;
  }
  if (permission !== "granted") {
    return stopReminder(deps, state);
  }
  const { saved } = state;
  const age = saved ? deps.now() - saved.at : Number.POSITIVE_INFINITY;
  if (
    saved &&
    saved.tz === deps.timeZone() &&
    saved.locale === locale &&
    age >= 0 &&
    age < REFRESH_DAYS * DAY_MS
  ) {
    return null;
  }
  const result = await keepReminder(deps, state, state.hour, locale);
  return result.status === "on" ? result.state : null;
};

/** Signed out: the account no longer holds this device. */
export const forgetSaved = (state: ReminderState): ReminderState =>
  state.saved ? { ...state, saved: null } : state;

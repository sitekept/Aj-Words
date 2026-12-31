import test from "node:test";
import assert from "node:assert/strict";
import { isPersonalKey } from "./account/device-data.ts";
import { WEB_PUSH_PUBLIC_KEY } from "./account/firebase-config.ts";
import { createReminderClient } from "./reminders-client.ts";
import {
  DEFAULT_HOUR,
  NO_REMINDER,
  REMINDER_HOURS,
  REMINDER_STORAGE_KEY,
  SNOOZE_DAYS,
  enableReminder,
  forgetSaved,
  isReminderHour,
  isSafari,
  markOffered,
  parseReminder,
  refreshReminder,
  reminderSupport,
  shouldOffer,
  snooze,
  stopReminder,
  timeZoneOf,
  type ReminderDeps,
  type ReminderState
} from "./reminders.ts";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-31T16:00:00.000Z");

test("the hours go from 9 to 21, 18 by default", () => {
  assert.equal(REMINDER_HOURS[0], 9);
  assert.equal(REMINDER_HOURS.at(-1), 21);
  assert.equal(REMINDER_HOURS.length, 13);
  assert.equal(DEFAULT_HOUR, 18);
  for (const bad of [8, 22, 9.5, "18", null, undefined, Number.NaN]) {
    assert.equal(isReminderHour(bad), false, String(bad));
  }
});

test("the time zone is the browser's, else its offset under a name Intl knows", () => {
  assert.equal(timeZoneOf("Asia/Jerusalem", -120), "Asia/Jerusalem");
  assert.equal(timeZoneOf(undefined, -120), "Etc/GMT-2");
  assert.equal(timeZoneOf("", 300), "Etc/GMT+5");
  assert.equal(timeZoneOf(undefined, 0), "Etc/GMT");
  const hour = new Intl.DateTimeFormat("en", {
    timeZone: timeZoneOf(undefined, -120),
    hour: "numeric",
    hourCycle: "h23"
  }).format(NOW);
  assert.equal(hour, "18");
});

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const OLD_IPHONE = IPHONE.replace("18_6", "16_3").replace("26.1", "16.3");
const CHROME_IPHONE = IPHONE.replace("Version/26.1", "CriOS/143.0");
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const facts = (userAgent: string, more = {}) => ({
  userAgent,
  maxTouchPoints: 5,
  installed: false,
  hasPush: true,
  ...more
});

test("an iPhone or an iPad needs Mila on the home screen, and iOS 16.4", () => {
  assert.equal(reminderSupport(facts(IPHONE, { hasPush: false })), "install");
  assert.equal(reminderSupport(facts(CHROME_IPHONE, { hasPush: false })), "install");
  assert.equal(reminderSupport(facts(IPHONE, { installed: true })), "ready");
  assert.equal(reminderSupport(facts(OLD_IPHONE, { hasPush: false })), "old-ios");
  assert.equal(reminderSupport(facts(OLD_IPHONE, { installed: true, hasPush: false })), "old-ios");
  assert.equal(reminderSupport(facts(IPHONE.replace("18_6", "16_4"))), "install");
  // An iPad presents itself as a Mac with a touch screen.
  assert.equal(reminderSupport(facts(MAC)), "install");
});

test("elsewhere, the browser's own capabilities decide", () => {
  assert.equal(reminderSupport(facts(ANDROID)), "ready");
  assert.equal(reminderSupport(facts(ANDROID, { hasPush: false })), "unsupported");
  assert.equal(reminderSupport(facts(MAC, { maxTouchPoints: 0 })), "ready");
});

test("Safari is told from the other browsers of the iPhone", () => {
  assert.equal(isSafari(IPHONE), true);
  assert.equal(isSafari(CHROME_IPHONE), false);
  assert.equal(isSafari(ANDROID), false);
});

test("the stored state survives a round trip and refuses nonsense", () => {
  const state: ReminderState = {
    on: true,
    hour: 9,
    snoozedUntil: 5,
    offers: 1,
    offeredOn: "2026-12-31",
    saved: { at: NOW, tz: "Asia/Jerusalem", locale: "he" }
  };
  assert.deepEqual(parseReminder(JSON.stringify(state)), state);
  for (const raw of [null, "", "{", "[]", "3", '{"hour":4,"on":"yes","saved":{"tz":1}}']) {
    assert.deepEqual(parseReminder(raw), NO_REMINDER, String(raw));
  }
});

test("the state follows the student, not the phone", () => {
  assert.ok(isPersonalKey(REMINDER_STORAGE_KEY));
});

const context = {
  support: "ready" as const,
  permission: "default" as NotificationPermission,
  now: NOW,
  today: "2026-12-31"
};

test("offered only where it can work and was not refused", () => {
  assert.equal(shouldOffer(NO_REMINDER, context), true);
  assert.equal(shouldOffer(NO_REMINDER, { ...context, support: "install" }), true);
  assert.equal(shouldOffer(NO_REMINDER, { ...context, support: "old-ios" }), false);
  assert.equal(shouldOffer(NO_REMINDER, { ...context, support: "unsupported" }), false);
  assert.equal(shouldOffer(NO_REMINDER, { ...context, permission: "denied" }), false);
  assert.equal(shouldOffer({ ...NO_REMINDER, on: true }, context), false);
});

test("« Pas maintenant » is heard for a long time", () => {
  const refused = snooze(NO_REMINDER, NOW);
  assert.equal(shouldOffer(refused, { ...context, now: NOW + (SNOOZE_DAYS - 1) * DAY }), false);
  assert.equal(shouldOffer(refused, { ...context, now: NOW + SNOOZE_DAYS * DAY }), true);
});

test("once a day at most, and ignored three times it stops asking", () => {
  let state = markOffered(NO_REMINDER, NOW, "2026-12-31");
  assert.equal(shouldOffer(state, context), false);
  assert.equal(shouldOffer(state, { ...context, now: NOW + DAY, today: "2027-01-01" }), true);
  state = markOffered(state, NOW + DAY, "2027-01-01");
  state = markOffered(state, NOW + 2 * DAY, "2027-01-02");
  assert.equal(shouldOffer(state, { ...context, now: NOW + 3 * DAY, today: "2027-01-03" }), false);
});

const setup = (overrides: Partial<ReminderDeps> = {}) => {
  const calls: string[] = [];
  const saved: unknown[] = [];
  const deps: ReminderDeps = {
    askPermission: async () => (calls.push("ask"), "granted"),
    register: async () => (calls.push("register"), "fid-1"),
    unregister: async () => void calls.push("unregister"),
    save: async (device) => (calls.push("save"), saved.push(device), true),
    timeZone: () => "Asia/Jerusalem",
    now: () => NOW,
    ...overrides
  };
  return { calls, saved, deps };
};

test("turning it on asks the browser at once, then saves the device", async () => {
  const { calls, saved, deps } = setup();
  const pending = enableReminder(deps, NO_REMINDER, 20, "he");
  assert.deepEqual(calls, ["ask"], "still inside the press");
  const result = await pending;
  assert.equal(result.status, "on");
  assert.deepEqual(saved, [{ token: "fid-1", tz: "Asia/Jerusalem", hour: 20, locale: "he" }]);
  assert.deepEqual(result.status === "on" && result.state, {
    ...NO_REMINDER,
    on: true,
    hour: 20,
    saved: { at: NOW, tz: "Asia/Jerusalem", locale: "he" }
  });
});

test("a refusal of the browser goes no further", async () => {
  for (const [answer, status] of [["denied", "denied"], ["default", "dismissed"]] as const) {
    const { calls, deps } = setup({ askPermission: async () => answer });
    assert.deepEqual(await enableReminder(deps, NO_REMINDER, 18, "fr"), { status });
    assert.deepEqual(calls, []);
  }
});

test("never « on » unless the account took it", async () => {
  const offline = setup({ save: async () => false });
  assert.equal((await enableReminder(offline.deps, NO_REMINDER, 18, "fr")).status, "failed");
  const broken = setup({ register: async () => Promise.reject(new Error("offline")) });
  assert.equal((await enableReminder(broken.deps, NO_REMINDER, 18, "fr")).status, "failed");
  assert.deepEqual(broken.saved, []);
});

const ON: ReminderState = {
  ...NO_REMINDER,
  on: true,
  hour: 19,
  saved: { at: NOW - DAY, tz: "Asia/Jerusalem", locale: "fr" }
};

test("stopping removes the device from the account first", async () => {
  const { calls, saved, deps } = setup({
    unregister: async () => Promise.reject(new Error("offline"))
  });
  assert.deepEqual(await stopReminder(deps, ON), { ...ON, on: false, saved: null });
  assert.deepEqual([calls, saved], [["save"], [null]]);
  assert.equal(await stopReminder(setup({ save: async () => false }).deps, ON), null);
});

test("nothing is asked when the account's copy is right", async () => {
  const { calls, deps } = setup();
  assert.equal(await refreshReminder(deps, ON, "granted", "fr"), null);
  assert.equal(await refreshReminder(deps, NO_REMINDER, "granted", "fr"), null);
  assert.deepEqual(calls, []);
});

test("the copy is put right after a trip, a change of language, a week or a sign-out", async () => {
  const cases: Array<[ReminderState, "fr" | "he"]> = [
    [{ ...ON, saved: { at: NOW - DAY, tz: "Europe/Paris", locale: "fr" } }, "fr"],
    [ON, "he"],
    [{ ...ON, saved: { ...ON.saved!, at: NOW - 8 * DAY } }, "fr"],
    // A clock set back.
    [{ ...ON, saved: { ...ON.saved!, at: NOW + DAY } }, "fr"],
    [forgetSaved(ON), "fr"]
  ];
  for (const [state, locale] of cases) {
    const { calls, saved, deps } = setup();
    const next = await refreshReminder(deps, state, "granted", locale);
    assert.deepEqual(next?.saved, { at: NOW, tz: "Asia/Jerusalem", locale });
    assert.deepEqual(calls, ["register", "save"], "the browser is not asked again");
    assert.equal((saved[0] as { hour: number }).hour, 19);
  }
});

test("a permission withdrawn in the browser stops the reminder", async () => {
  const { saved, deps } = setup();
  assert.equal((await refreshReminder(deps, ON, "denied", "fr"))?.on, false);
  assert.deepEqual(saved, [null]);
});

// ------------------------------------------------------------------- Firebase

const WORKER = { pushManager: { getSubscription: async () => ({}) } } as never;

const fakeMessaging = (overrides: object = {}) => {
  const seen: unknown[] = [];
  let listener: ((fid: string) => void) | null = null;
  return {
    seen,
    listening: () => listener !== null,
    loaded: {
      isSupported: async () => true,
      getMessaging: (app: unknown) => ({ app }),
      onRegistered: (_messaging: unknown, next: (fid: string) => void) => {
        listener = next;
        return () => (listener = null);
      },
      register: async (_messaging: unknown, options: unknown) => {
        seen.push(options);
        listener?.("fid-9");
      },
      unregister: async () => void seen.push("unregister"),
      ...overrides
    } as never
  };
};

test("the device registers with Mila's own worker and the public key", async () => {
  const fcm = fakeMessaging();
  const client = createReminderClient({
    worker: async () => WORKER,
    loadApp: async () => ({}) as never,
    loadMessaging: async () => fcm.loaded
  });
  assert.equal(await client.register(), "fid-9");
  assert.deepEqual(fcm.seen, [
    { vapidKey: WEB_PUSH_PUBLIC_KEY, serviceWorkerRegistration: WORKER }
  ]);
  assert.equal(fcm.listening(), false);
});

test("without a service worker, nothing of Firebase is loaded", async () => {
  const client = createReminderClient({
    worker: async () => Promise.reject(new Error("no service worker")),
    loadApp: async () => assert.fail("loaded"),
    loadMessaging: async () => assert.fail("loaded")
  });
  await assert.rejects(client.register(), /no service worker/);
});

test("a registration that fails, or never answers, is an error", async () => {
  const base = { worker: async () => WORKER, loadApp: async () => ({}) as never };
  for (const [overrides, reason] of [
    [{ isSupported: async () => false }, /unsupported/],
    [{ register: async () => Promise.reject(new Error("refused")) }, /refused/],
    [{ register: async () => undefined }, /timeout/]
  ] as const) {
    const fcm = fakeMessaging(overrides);
    const client = createReminderClient({
      ...base,
      loadMessaging: async () => fcm.loaded,
      timeoutMs: 20
    });
    await assert.rejects(client.register(), reason);
  }
});

test("a subscription the browser dropped is made again, not believed", async () => {
  let subscribed = false;
  let remembered = true;
  const fcm = fakeMessaging();
  const loaded = fcm.loaded as unknown as Record<string, (...args: unknown[]) => Promise<void>>;
  const { register } = loaded;
  loaded.register = async (...args) => {
    // What the installed SDK does: no new subscription while it remembers one.
    subscribed ||= !remembered;
    await register(...args);
  };
  loaded.unregister = async () => void (remembered = false);
  const client = createReminderClient({
    worker: async () =>
      ({ pushManager: { getSubscription: async () => (subscribed ? {} : null) } }) as never,
    loadApp: async () => ({}) as never,
    loadMessaging: async () => fcm.loaded
  });
  assert.equal(await client.register(), "fid-9");
  assert.equal(subscribed, true);
  assert.equal(fcm.seen.length, 2);
});

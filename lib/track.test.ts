import assert from "node:assert/strict";
import { test } from "node:test";
import {
  analyticsConfig,
  canTrack,
  cleanAddress,
  CONSENT,
  keepHistoryPrivate,
  SENT_NAMES,
  startTracking,
  toHit,
  toTrackedList,
  track,
  type TrackEvent
} from "./track.ts";

test("runs on the production domain only, with the features on", () => {
  assert.equal(canTrack(true, "aj-words.vercel.app"), true);
  assert.equal(canTrack(false, "aj-words.vercel.app"), false);
  for (const host of ["localhost", "aj-words-git-mila-ia.vercel.app", "aj-words.vercel.app.evil.test"]) {
    assert.equal(canTrack(true, host), false, host);
  }
});

test("a list made by a student is never named", () => {
  assert.equal(toTrackedList("amirnet-mots-1", true), "amirnet-mots-1");
  assert.equal(toTrackedList("mock:amirnet:1", true), "mock:amirnet:1");
  assert.equal(toTrackedList("4f0c-uuid", false), "local");
  assert.equal(toTrackedList("Liste de Dana", true), "local");
});

test("an event keeps its known fields and drops whatever else was slipped in", () => {
  const event = {
    name: "exercise_done",
    format: "choice",
    family: "amirnet",
    list: toTrackedList("amirnet-mots-1", true),
    email: "x@example.com",
    firstName: "Dana"
  } as TrackEvent;
  assert.deepEqual(toHit(event), {
    name: "exercise_done",
    params: { format: "choice", family: "amirnet", list: "amirnet-mots-1" }
  });
});

test("free text forced through a field does not get out", () => {
  const forced = {
    name: "exercise_done",
    format: "Dana Cohen",
    family: "Dana Cohen",
    list: "dana@example.com"
  } as unknown as TrackEvent;
  assert.deepEqual(toHit(forced).params, { format: "other", family: "perso", list: "local" });
  assert.deepEqual(toHit({ name: "coach_open", source: "Dana" } as unknown as TrackEvent).params, {
    source: "other"
  });
});

test("numbers are whole and bounded", () => {
  assert.deepEqual(toHit({ name: "session_end", seconds: 12.6 }).params, { seconds: 13 });
  assert.deepEqual(toHit({ name: "session_end", seconds: Number.NaN }).params, { seconds: 0 });
  assert.deepEqual(toHit({ name: "push_accepted", hour: 99 }).params, { hour: 23 });
  assert.deepEqual(
    toHit({ name: "plan_created", family: "yael", daysLeft: -3, minutes: 10 }).params,
    { family: "yael", days_left: 0, minutes: 10 }
  );
  assert.deepEqual(toHit({ name: "daily_done", cards: 10, withPlan: true }).params, {
    cards: 10,
    with_plan: 1
  });
});

test("no event takes a name Google keeps for itself", () => {
  const reserved = ["session_start", "first_visit", "first_open", "user_engagement", "error"];
  const names = Object.values(SENT_NAMES);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.every((name) => !reserved.includes(name) && /^[a-z][a-z_]{0,39}$/.test(name)));
});

test("an address loses its parameters and its fragment", () => {
  assert.equal(cleanAddress("https://aj-words.vercel.app/?list=x&lang=he#pair=1"), "https://aj-words.vercel.app/");
  assert.equal(cleanAddress(""), "");
  assert.equal(cleanAddress("about:blank?x=1"), "");
  const config = analyticsConfig("https://aj-words.vercel.app/?list=x", "https://a.test/s?q=secret");
  assert.equal(config.page_location, "https://aj-words.vercel.app/");
  assert.equal(config.page_referrer, "https://a.test/s");
  assert.equal(config.allow_google_signals, false);
});

test("advertising is refused", () => {
  assert.equal(CONSENT.ad_storage, "denied");
  assert.equal(CONSENT.ad_user_data, "denied");
  assert.equal(CONSENT.ad_personalization, "denied");
});

test("a script cannot listen to the page's address changes, the app still changes it", () => {
  const calls: string[] = [];
  const history = {
    pushState: (_: unknown, __: string, url?: string | URL | null) => void calls.push(`push ${url}`),
    replaceState: (_: unknown, __: string, url?: string | URL | null) => void calls.push(`replace ${url}`)
  };
  keepHistoryPrivate(history);
  const seen: unknown[] = [];
  // What an analytics script does, in strict mode: wrap, then assign.
  const original = history.replaceState;
  history.replaceState = (...args) => {
    seen.push(args[2]);
    original(...args);
  };
  history.replaceState(null, "", "/?list=x");
  history.pushState(null, "", "/a");
  assert.deepEqual(calls, ["replace /?list=x", "push /a"]);
  assert.deepEqual(seen, []);
});

test("off, the two entry points do nothing", () => {
  assert.doesNotThrow(() => {
    startTracking();
    track({ name: "login" });
  });
});

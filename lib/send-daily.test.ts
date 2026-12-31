import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import {
  MARKER_ID,
  createAssertion,
  createGoogleBackend,
  localTime,
  parseServiceAccount,
  readSendResult,
  reminderMessage,
  reminderText,
  runDaily,
  selectCandidates,
  type DailyBackend,
  type DeviceRow,
  type SendResult
} from "./send-daily.ts";

// 18 h 20 in Jerusalem, 17 h 20 in Paris, 11 h 20 in New York.
const NOW = new Date("2026-12-31T16:20:00.000Z");

const device = (uid: string, id: string, data: object = {}): DeviceRow => ({
  uid,
  id,
  updateTime: `v-${uid}-${id}`,
  data: {
    token: `token-${uid}-${id}`,
    tz: "Asia/Jerusalem",
    hour: 18,
    locale: "fr",
    updatedAt: "2026-12-30T10:00:00.000Z",
    ...data
  }
});
const marker = (uid: string, date: string): DeviceRow => ({
  uid,
  id: MARKER_ID,
  updateTime: `v-${uid}-marker`,
  data: { date }
});

test("the local day and hour follow the zone, midnight included", () => {
  assert.deepEqual(localTime(NOW, "Asia/Jerusalem"), { date: "2026-12-31", hour: 18 });
  assert.deepEqual(localTime(NOW, "Asia/Tokyo"), { date: "2027-01-01", hour: 1 });
  assert.deepEqual(localTime(new Date("2026-12-31T22:05:00Z"), "Asia/Jerusalem"), {
    date: "2027-01-01",
    hour: 0
  });
  // Summer time.
  assert.equal(localTime(new Date("2026-07-01T15:00:00Z"), "Asia/Jerusalem")?.hour, 18);
  assert.equal(localTime(NOW, "Mars/Base"), null);
});

test("only the people whose chosen hour it is, where they are", () => {
  const chosen = selectCandidates(
    [
      device("jerusalem", "phone"),
      device("paris-18", "phone", { tz: "Europe/Paris" }),
      device("paris-17", "phone", { tz: "Europe/Paris", hour: 17 }),
      device("later", "phone", { hour: 19 }),
      device("earlier", "phone", { hour: 17 })
    ],
    NOW
  );
  assert.deepEqual(chosen.map(({ uid }) => uid).sort(), ["jerusalem", "paris-17"]);
});

test("a device that makes no sense is left out", () => {
  const rows = [
    { token: "" },
    { token: 3 },
    { tz: "nowhere" },
    { tz: undefined },
    { hour: "18" },
    // One o'clock in Tokyo: outside 9 to 21, whatever the document says.
    { tz: "Asia/Tokyo", hour: 1 }
  ].map((data, index) => device(`p${index}`, "phone", data));
  assert.deepEqual(selectCandidates(rows, NOW), []);
});

test("one candidate per person, the last device used first", () => {
  const [person, ...others] = selectCandidates(
    [
      device("a", "old", { updatedAt: "2026-12-01T00:00:00.000Z" }),
      device("a", "new", { updatedAt: "2026-12-31T00:00:00.000Z", locale: "he" }),
      device("a", "evening", { hour: 21 })
    ],
    NOW
  );
  assert.equal(others.length, 0);
  assert.deepEqual(person.devices.map(({ id }) => id), ["new", "old"]);
  assert.equal(person.devices[0].locale, "he");
});

test("nobody is chosen twice in a day, even after a flight west", () => {
  const rows = [device("a", "phone")];
  assert.equal(selectCandidates([...rows, marker("a", "2026-12-31")], NOW).length, 0);
  assert.equal(selectCandidates([...rows, marker("a", "2027-01-01")], NOW).length, 0);
  const [again] = selectCandidates([...rows, marker("a", "2026-12-30")], NOW);
  assert.equal(again.marker, "v-a-marker");
});

test("the text is in the student's language and says what is ready", () => {
  assert.equal(
    reminderText("fr", "", "2026-12-31"),
    "Ta petite séance est prête\u00a0: 10 cartes, environ 5 min."
  );
  assert.equal(
    reminderText("he", "", "2026-12-31"),
    "התרגול היומי שלכם מוכן: 10 כרטיסיות, בערך 5 דקות."
  );
});

test("no figure the day before the exam, when the session has another size", () => {
  const plan = (date: string) =>
    JSON.stringify({ subject: "amirnet", date, minutes: 10, excluded: [] });
  assert.equal(reminderText("fr", plan("2027-01-01"), "2026-12-31"), "Ta petite séance est prête.");
  assert.match(reminderText("fr", plan("2027-01-02"), "2026-12-31"), /10 cartes/);
  assert.match(reminderText("fr", "not json", "2026-12-31"), /10 cartes/);
});

test("the service worker shows the message as it is sent", async () => {
  const shown: Array<{ title: string; options: { body: string; data: { url: string } } }> = [];
  const handlers = new Map<string, (event: object) => void>();
  vm.runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), {
    URL,
    self: {
      location: { origin: "https://aj-words.vercel.app" },
      addEventListener: (type: string, run: (event: object) => void) => handlers.set(type, run),
      registration: {
        showNotification: async (title: string, options: never) => void shown.push({ title, options })
      }
    }
  });
  const { message } = reminderMessage("t", "Ta petite séance est prête.");
  // What a browser receives (externalizePayload in the installed SDK).
  const received = {
    from: "1",
    fcmMessageId: "2",
    notification: message.webpush.notification,
    fcmOptions: message.webpush.fcm_options
  };
  let work: unknown;
  handlers.get("push")!({
    data: { json: () => received },
    waitUntil: (promise: unknown) => (work = promise)
  });
  await work;
  assert.equal(shown[0].title, "Mila");
  assert.equal(shown[0].options.body, "Ta petite séance est prête.");
  assert.equal(shown[0].options.data.url, "https://aj-words.vercel.app/");
});

test("only FCM's own code says that a device is gone", () => {
  const error = (code: number, errorCode?: string) => ({
    error: { code, details: errorCode ? [{ "@type": "FcmError", errorCode }] : undefined }
  });
  assert.equal(readSendResult(200, { name: "m" }), "sent");
  assert.equal(readSendResult(404, error(404, "UNREGISTERED")), "gone");
  assert.equal(readSendResult(404, error(404, "UNREGISTERED_FID")), "gone");
  assert.equal(readSendResult(404, error(404)), "failed");
  assert.equal(readSendResult(400, error(400, "INVALID_ARGUMENT")), "failed");
  assert.equal(readSendResult(503, null), "failed");
});

// -------------------------------------------------------------------- the run

const fakeBackend = (
  rows: DeviceRow[],
  options: {
    days?: Record<string, Array<Record<string, unknown>>>;
    results?: Record<string, SendResult>;
    claimed?: boolean;
    plan?: string | null;
  } = {}
) => {
  const writes: string[] = [];
  const backend: DailyBackend = {
    devices: async () => rows,
    days: async (uid) => options.days?.[uid] ?? [],
    plan: async () => (options.plan === undefined ? "" : options.plan),
    claim: async ({ uid }) => (writes.push(`claim ${uid}`), options.claimed ?? true),
    send: async (token) => (writes.push(`send ${token}`), options.results?.[token] ?? "sent"),
    forget: async (uid, { id }) => void writes.push(`forget ${uid} ${id}`)
  };
  return { backend, writes };
};

test("the simulation writes nothing and sends nothing", async () => {
  const { backend, writes } = fakeBackend(
    [device("a", "phone"), device("a", "tablet"), device("b", "phone"), marker("z", "2026-01-01")],
    { days: { b: [{ sessions: 0 }, { sessions: 2 }] } }
  );
  assert.deepEqual(await runDaily(backend, { now: NOW, send: false }), {
    devices: 3,
    due: 2,
    done: 1,
    notified: 1,
    gone: 0,
    failed: 0
  });
  assert.deepEqual(writes, []);
});

test("one notification per person, claimed before it is sent", async () => {
  const { backend, writes } = fakeBackend([
    device("a", "phone", { updatedAt: "2026-12-31T00:00:00.000Z" }),
    device("a", "tablet")
  ]);
  const report = await runDaily(backend, { now: NOW, send: true });
  assert.equal(report.notified, 1);
  assert.deepEqual(writes, ["claim a", "send token-a-phone"]);
});

test("a dead device is forgotten and the next one is tried", async () => {
  const { backend, writes } = fakeBackend(
    [device("a", "phone", { updatedAt: "2026-12-31T00:00:00.000Z" }), device("a", "tablet")],
    { results: { "token-a-phone": "gone" } }
  );
  const report = await runDaily(backend, { now: NOW, send: true });
  assert.deepEqual([report.notified, report.gone], [1, 1]);
  assert.deepEqual(writes, [
    "claim a",
    "send token-a-phone",
    "forget a phone",
    "send token-a-tablet"
  ]);
});

test("without a sure answer, no second device and nothing forgotten", async () => {
  const { backend, writes } = fakeBackend(
    [device("a", "phone", { updatedAt: "2026-12-31T00:00:00.000Z" }), device("a", "tablet")],
    { results: { "token-a-phone": "failed" } }
  );
  assert.equal((await runDaily(backend, { now: NOW, send: true })).failed, 1);
  assert.deepEqual(writes, ["claim a", "send token-a-phone"]);
});

test("nothing is sent to someone another run took, or whose account is gone", async () => {
  const taken = fakeBackend([device("a", "phone")], { claimed: false });
  assert.equal((await runDaily(taken.backend, { now: NOW, send: true })).notified, 0);
  assert.deepEqual(taken.writes, ["claim a"]);
  const deleted = fakeBackend([device("a", "phone")], { plan: null });
  assert.equal((await runDaily(deleted.backend, { now: NOW, send: true })).notified, 0);
  assert.deepEqual(deleted.writes, []);
});

// ------------------------------------------------- Google, on invented answers

const ACCOUNT = { project_id: "demo", client_email: "robot@demo.test", private_key: "none" };

const fakeGoogle = (answers: (url: string, init: RequestInit) => [number, unknown]) => {
  const requests: Array<{ url: string; method: string; body: unknown }> = [];
  const backend = createGoogleBackend({
    account: ACCOUNT,
    sign: () => "signature",
    now: () => NOW,
    fetch: async (url, init) => {
      if (url === "https://oauth2.googleapis.com/token") {
        return Response.json({ access_token: "access" });
      }
      assert.equal((init.headers as Record<string, string>).Authorization, "Bearer access");
      requests.push({
        url,
        method: String(init.method),
        body: init.body ? JSON.parse(String(init.body)) : null
      });
      const [status, body] = answers(url, init);
      return Response.json(body, { status });
    }
  });
  return { backend, requests };
};

const ROOT = "projects/demo/databases/(default)/documents";
const API = `https://firestore.googleapis.com/v1/${ROOT}`;

test("the devices are read page after page", async () => {
  const documentOf = (index: number) => ({
    document: {
      name: `${ROOT}/users/u${index}/devices/device-${index}`,
      updateTime: "2026-12-31T00:00:00.000001Z",
      fields: { hour: { integerValue: "18" }, token: { stringValue: "t" } }
    }
  });
  let page = 0;
  const { backend, requests } = fakeGoogle(() => {
    page += 1;
    return [200, page === 1 ? Array.from({ length: 300 }, (_, i) => documentOf(i)) : [{ readTime: "x" }]];
  });
  const rows = await backend.devices();
  assert.equal(rows.length, 300);
  assert.deepEqual(rows[7], {
    uid: "u7",
    id: "device-7",
    updateTime: "2026-12-31T00:00:00.000001Z",
    data: { hour: 18, token: "t" }
  });
  assert.equal(requests[0].url, `${API}:runQuery`);
  assert.deepEqual(
    (requests[1].body as { structuredQuery: { startAt: unknown } }).structuredQuery.startAt,
    { values: [{ referenceValue: `${ROOT}/users/u299/devices/device-299` }], before: false }
  );
});

test("the marker is written only if nobody wrote it since", async () => {
  const candidate = { uid: "u", date: "2026-12-31", devices: [], marker: null };
  const first = fakeGoogle(() => [200, {}]);
  assert.equal(await first.backend.claim(candidate), true);
  assert.deepEqual(first.requests[0], {
    url: `${API}/users/u/devices/last-reminder?currentDocument.exists=false`,
    method: "PATCH",
    body: { fields: { date: { stringValue: "2026-12-31" } } }
  });
  const second = fakeGoogle(() => [400, { error: { status: "FAILED_PRECONDITION" } }]);
  assert.equal(await second.backend.claim({ ...candidate, marker: "v1" }), false);
  assert.match(second.requests[0].url, /currentDocument\.updateTime=v1$/);
  await assert.rejects(fakeGoogle(() => [403, {}]).backend.claim(candidate), /403/);
  const malformed = fakeGoogle(() => [400, { error: { status: "INVALID_ARGUMENT" } }]);
  await assert.rejects(malformed.backend.claim(candidate), /400/);
});

test("a key without rights stops everything, a server in trouble does not", async () => {
  await assert.rejects(fakeGoogle(() => [403, {}]).backend.send("t", "b"), /droits/);
  assert.equal(await fakeGoogle(() => [503, {}]).backend.send("t", "b"), "failed");
});

test("days and plan are read for one person; no profile is no plan at all", async () => {
  const { backend, requests } = fakeGoogle((url) =>
    url.endsWith(":runQuery")
      ? [200, [{ document: { name: "d", fields: { sessions: { integerValue: "2" } } } }]]
      : [404, {}]
  );
  assert.deepEqual(await backend.days("u", "2026-12-31"), [{ sessions: 2 }]);
  assert.equal(requests[0].url, `${API}/users/u:runQuery`);
  assert.equal(await backend.plan("u"), null);
});

test("the request for access is signed for this account, for an hour", () => {
  const [header, claims, signature] = createAssertion(ACCOUNT, NOW, (input, key) =>
    `${input.split(".").length}-${key}`
  ).split(".");
  const read = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString());
  assert.deepEqual(read(header), { alg: "RS256", typ: "JWT" });
  assert.equal(read(claims).iss, ACCOUNT.client_email);
  assert.equal(read(claims).exp - read(claims).iat, 3600);
  assert.equal(signature, "2-none");
});

test("a wrong key file is refused, and never quoted", () => {
  assert.throws(() => parseServiceAccount("SECRET{", "demo"), (error: Error) => !/SECRET/.test(error.message));
  assert.throws(() => parseServiceAccount("{}", "demo"), /compte de service/);
  assert.throws(() => parseServiceAccount(JSON.stringify(ACCOUNT), "other"), /projet other/);
  assert.deepEqual(parseServiceAccount(JSON.stringify(ACCOUNT), "demo"), ACCOUNT);
});

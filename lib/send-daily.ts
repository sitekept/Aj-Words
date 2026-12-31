// Who gets today's reminder, and what it says: the logic of
// scripts/send-daily.mjs. Never imported by the app. The network, the signature
// and the clock are injected, so all of it is tested without any request.
//
// Rules: one notification per person and per local day at most, in the hour
// they chose, never when a series was finished that day, in their language.
// When something is not sure (no answer, a run cut short), nobody is written to
// twice: a reminder lost is better than two.

import type { DeviceDoc } from "./account/model.ts";
import { DAILY_CARDS, estimateMinutes } from "./daily-session.ts";
import { addDays, parsePlan } from "./exam-plan.ts";
import { MESSAGES } from "./i18n/index.ts";
import { isReminderHour } from "./reminders.ts";
import { TRACKED_HOST } from "./track.ts";

const MILA_URL = `https://${TRACKED_HOST}/`;

/**
 * users/{uid}/devices/last-reminder — { date }: the last local day this person
 * was written to. Beside the devices, so that « Supprimer mes données », which
 * empties the collection, takes it too, and one query reads both.
 */
export const MARKER_ID = "last-reminder";

// ------------------------------------------------------------------ choosing

export interface DeviceRow {
  uid: string;
  id: string;
  /** As stored: nothing in it is trusted. */
  data: Record<string, unknown>;
  /** Firestore's version of the document. */
  updateTime: string;
}

export interface TargetDevice {
  id: string;
  token: string;
  locale: DeviceDoc["locale"];
  hour: number;
  updateTime: string;
}

export interface Candidate {
  uid: string;
  /** Their local day. */
  date: string;
  /** Those whose hour it is, the last one used first. */
  devices: TargetDevice[];
  /** Version of the marker to replace, null when there is none. */
  marker: string | null;
}

/** Day and hour at `now` in a time zone; null for one that does not exist. */
export const localTime = (now: Date, tz: string): { date: string; hour: number } | null => {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit"
      })
        .formatToParts(now)
        .map(({ type, value }) => [type, value])
    );
    return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
  } catch {
    return null;
  }
};

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** The people whose chosen hour it is, not yet written to today. */
export const selectCandidates = (rows: readonly DeviceRow[], now: Date): Candidate[] => {
  const markers = new Map(
    rows.filter(({ id }) => id === MARKER_ID).map((row) => [row.uid, row])
  );
  const people = new Map<string, Candidate>();
  const newestFirst = rows
    .filter(({ id }) => id !== MARKER_ID)
    .sort((a, b) => text(b.data.updatedAt).localeCompare(text(a.data.updatedAt)));

  for (const { uid, id, data, updateTime } of newestFirst) {
    const token = text(data.token);
    const local = localTime(now, text(data.tz) || "invalid");
    if (!token || !local || !isReminderHour(data.hour) || local.hour !== data.hour) {
      continue;
    }
    const marker = markers.get(uid);
    // « >= »: after a flight west, the same day comes twice.
    if (marker && text(marker.data.date) >= local.date) {
      continue;
    }
    const candidate = people.get(uid) ?? {
      uid,
      date: local.date,
      devices: [],
      marker: marker?.updateTime ?? null
    };
    candidate.devices.push({
      id,
      token,
      locale: data.locale === "he" ? "he" : "fr",
      hour: data.hour,
      updateTime
    });
    people.set(uid, candidate);
  }
  return [...people.values()];
};

/** One series finished on any device: the day is done, whatever the series. */
export const isDayDone = (days: ReadonlyArray<Record<string, unknown>>): boolean =>
  days.some(({ sessions }) => typeof sessions === "number" && sessions > 0);

// --------------------------------------------------------------- the message

/**
 * The text. The day before the exam the session has another size
 * (lib/daily-session.ts), which only the phone knows: no figure then.
 */
export const reminderText = (locale: DeviceDoc["locale"], plan: string, date: string): string => {
  const { ready, readyPlain } = MESSAGES[locale].reminders.notification;
  return parsePlan(plan)?.date === addDays(date, 1)
    ? readyPlain
    : ready(DAILY_CARDS, estimateMinutes(DAILY_CARDS));
};

/**
 * The body of FCM's `messages:send`. The service worker (public/sw.js) receives
 * `webpush.notification` as `notification` and the link as `fcmOptions.link`.
 */
export const reminderMessage = (token: string, body: string) => ({
  message: {
    // The Firebase Installation ID, which replaces the registration tokens.
    fid: token,
    webpush: {
      // A phone switched off gets it within two hours, or not at all.
      headers: { TTL: "7200", Urgency: "normal" },
      notification: { title: "Mila", body },
      fcm_options: { link: MILA_URL }
    }
  }
});

export type SendResult =
  | "sent"
  /** The device no longer exists for Google: forget it. */
  | "gone"
  | "failed";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** « Not found » alone may be about the project: only FCM's own code erases. */
export const readSendResult = (status: number, body: unknown): SendResult => {
  if (status >= 200 && status < 300) {
    return "sent";
  }
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const codes = (Array.isArray(error.details) ? error.details : [])
    .filter(isRecord)
    .map(({ errorCode }) => errorCode);
  return codes.includes("UNREGISTERED") || codes.includes("UNREGISTERED_FID") ? "gone" : "failed";
};

// ------------------------------------------------------------------- the run

export interface DailyBackend {
  /** Every document of every `devices` collection. */
  devices(): Promise<DeviceRow[]>;
  /** The `days` documents of one person for one local day. */
  days(uid: string, date: string): Promise<Array<Record<string, unknown>>>;
  /** The exam plan of the profile, "" without one; null when there is no profile. */
  plan(uid: string): Promise<string | null>;
  /** Writes the marker; false when another run was faster. */
  claim(candidate: Candidate): Promise<boolean>;
  send(token: string, body: string): Promise<SendResult>;
  /** Forgets a device, unless it has registered again since it was read. */
  forget(uid: string, device: TargetDevice): Promise<void>;
}

export interface DailyReport {
  /** Devices with a reminder. */
  devices: number;
  /** People whose hour it is, not yet written to today. */
  due: number;
  /** Left alone: a series is already finished today. */
  done: number;
  /** Devices that would be notified (simulation), or were. One per person. */
  notified: number;
  gone: number;
  failed: number;
}

/** `send` false reads and counts, and writes nothing anywhere. */
export const runDaily = async (
  backend: DailyBackend,
  { now, send }: { now: Date; send: boolean }
): Promise<DailyReport> => {
  const rows = await backend.devices();
  const candidates = selectCandidates(rows, now);
  const report: DailyReport = {
    devices: rows.filter(({ id }) => id !== MARKER_ID).length,
    due: candidates.length,
    done: 0,
    notified: 0,
    gone: 0,
    failed: 0
  };

  for (const candidate of candidates) {
    const { uid, date, devices } = candidate;
    if (isDayDone(await backend.days(uid, date))) {
      report.done += 1;
      continue;
    }
    const plan = await backend.plan(uid);
    if (plan === null) {
      // The account is being deleted.
      continue;
    }
    if (!send) {
      report.notified += 1;
      continue;
    }
    // Before sending: a run cut in the middle must not write twice.
    if (!(await backend.claim(candidate))) {
      continue;
    }
    for (const device of devices) {
      const result = await backend.send(device.token, reminderText(device.locale, plan, date));
      if (result === "sent") {
        report.notified += 1;
        break;
      }
      if (result === "failed") {
        // It may have arrived: the person's other devices are left alone.
        report.failed += 1;
        break;
      }
      report.gone += 1;
      await backend.forget(uid, device);
    }
  }
  return report;
};

// ----------------------------------------------------- Google's REST services

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export const parseServiceAccount = (raw: string, projectId: string): ServiceAccount => {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    // The parser's own message would quote the file.
    throw new Error("Le fichier de clé n'est pas un JSON lisible.");
  }
  if (
    !isRecord(value) ||
    typeof value.client_email !== "string" ||
    typeof value.private_key !== "string"
  ) {
    throw new Error("Le fichier de clé n'est pas celui d'un compte de service.");
  }
  if (value.project_id !== projectId) {
    throw new Error(`La clé n'est pas celle du projet ${projectId}.`);
  }
  return {
    project_id: projectId,
    client_email: value.client_email,
    private_key: value.private_key
  };
};

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPES = [
  "https://www.googleapis.com/auth/datastore",
  "https://www.googleapis.com/auth/firebase.messaging"
].join(" ");

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** The signed request for an access token; `sign` is RS256, in base64url. */
export const createAssertion = (
  account: ServiceAccount,
  now: Date,
  sign: (input: string, privateKey: string) => string
): string => {
  const issued = Math.floor(now.getTime() / 1000);
  const input = [
    base64url({ alg: "RS256", typ: "JWT" }),
    base64url({
      iss: account.client_email,
      scope: SCOPES,
      aud: TOKEN_URL,
      iat: issued,
      exp: issued + 3600
    })
  ].join(".");
  return `${input}.${sign(input, account.private_key)}`;
};

type FirestoreValue = Record<string, unknown>;

/** Only the kinds these documents hold. */
const plainValue = (value: FirestoreValue): unknown =>
  "integerValue" in value
    ? Number(value.integerValue)
    : (value.stringValue ?? value.doubleValue ?? value.booleanValue);

const plainFields = (document: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(isRecord(document.fields) ? document.fields : {}).map(([key, value]) => [
      key,
      plainValue(value as FirestoreValue)
    ])
  );

const PAGE = 300;
const TIMEOUT_MS = 30_000;

export const createGoogleBackend = ({
  account,
  fetch,
  sign,
  now
}: {
  account: ServiceAccount;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  sign: (input: string, privateKey: string) => string;
  now: () => Date;
}): DailyBackend => {
  const root = `projects/${account.project_id}/databases/(default)/documents`;
  const firestore = `https://firestore.googleapis.com/v1/${root}`;
  let access: Promise<string> | null = null;

  const post = (url: string, init: RequestInit) =>
    fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });

  const accessToken = async (): Promise<string> => {
    const response = await post(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: createAssertion(account, now(), sign)
      })
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok || !isRecord(body) || typeof body.access_token !== "string") {
      throw new Error(`Google a refusé la clé (${response.status}).`);
    }
    return body.access_token;
  };

  const request = async (url: string, method: string, body?: object) => {
    access ??= accessToken();
    const response = await post(url, {
      method,
      headers: { Authorization: `Bearer ${await access}`, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  };

  /** Never the answer itself in the message: it can name a person's document. */
  const refused = (what: string, status: number) =>
    new Error(`Firestore : ${what} a échoué (${status}).`);

  const query = async (parent: string, structuredQuery: object) => {
    const { status, body } = await request(`${parent}:runQuery`, "POST", { structuredQuery });
    if (status !== 200 || !Array.isArray(body)) {
      throw refused("la lecture", status);
    }
    return body
      .filter(isRecord)
      .map(({ document }) => document)
      .filter(isRecord);
  };

  const devicePath = (uid: string, id: string) =>
    `${firestore}/users/${encodeURIComponent(uid)}/devices/${encodeURIComponent(id)}`;

  return {
    async devices() {
      const rows: DeviceRow[] = [];
      for (let last: string | null = null; ; ) {
        const documents: Array<Record<string, unknown>> = await query(firestore, {
          from: [{ collectionId: "devices", allDescendants: true }],
          orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
          limit: PAGE,
          ...(last ? { startAt: { values: [{ referenceValue: last }], before: false } } : {})
        });
        for (const document of documents) {
          const [, uid, id] =
            text(document.name).match(/\/documents\/users\/([^/]+)\/devices\/([^/]+)$/) ?? [];
          if (uid && id) {
            rows.push({ uid, id, data: plainFields(document), updateTime: text(document.updateTime) });
          }
        }
        if (documents.length < PAGE) {
          return rows;
        }
        last = text(documents.at(-1)?.name);
      }
    },

    async days(uid, date) {
      const documents = await query(`${firestore}/users/${encodeURIComponent(uid)}`, {
        from: [{ collectionId: "days" }],
        select: { fields: [{ fieldPath: "sessions" }] },
        where: {
          fieldFilter: {
            field: { fieldPath: "date" },
            op: "EQUAL",
            value: { stringValue: date }
          }
        }
      });
      return documents.map(plainFields);
    },

    async plan(uid) {
      const { status, body } = await request(
        `${firestore}/users/${encodeURIComponent(uid)}?mask.fieldPaths=plan`,
        "GET"
      );
      if (status === 404) {
        return null;
      }
      if (status !== 200 || !isRecord(body)) {
        throw refused("la lecture", status);
      }
      return text(plainFields(body).plan);
    },

    async claim({ uid, date, marker }) {
      const condition = new URLSearchParams(
        marker ? { "currentDocument.updateTime": marker } : { "currentDocument.exists": "false" }
      );
      const { status, body } = await request(
        `${devicePath(uid, MARKER_ID)}?${condition}`,
        "PATCH",
        { fields: { date: { stringValue: date } } }
      );
      if (status === 200) {
        return true;
      }
      // The condition no longer holds: another run took this person.
      const reason = isRecord(body) && isRecord(body.error) ? text(body.error.status) : "";
      if (["ALREADY_EXISTS", "FAILED_PRECONDITION", "NOT_FOUND", "ABORTED"].includes(reason)) {
        return false;
      }
      throw refused("l'écriture", status);
    },

    async send(token, body) {
      let answer: { status: number; body: unknown };
      try {
        answer = await request(
          `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`,
          "POST",
          reminderMessage(token, body)
        );
      } catch {
        return "failed";
      }
      if (answer.status === 401 || answer.status === 403) {
        // The key, not the device: nobody else would be written to either.
        throw new Error(`Envoi refusé (${answer.status}) : vérifie les droits de la clé.`);
      }
      return readSendResult(answer.status, answer.body);
    },

    async forget(uid, { id, updateTime }) {
      const condition = new URLSearchParams({ "currentDocument.updateTime": updateTime });
      await request(`${devicePath(uid, id)}?${condition}`, "DELETE").catch(() => undefined);
    }
  };
};

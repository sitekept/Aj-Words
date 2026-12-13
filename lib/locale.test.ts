import test from "node:test";
import assert from "node:assert/strict";

// lib/locale.ts reads window.localStorage, window.location and
// window.history: give the node test runner in-memory ones, with switches to
// make storage throw on read or on write (Safari lockdown, quota, blocked
// site data).
const entries = new Map<string, string>();
let failingRead = false;
let failingWrite = false;
let href = "http://localhost:3000/";
const replaced: string[] = [];

const fakeStorage = {
  getItem: (key: string) => {
    if (failingRead) {
      throw new Error("storage unavailable");
    }
    return entries.has(key) ? (entries.get(key) as string) : null;
  },
  setItem: (key: string, value: string) => {
    if (failingWrite) {
      throw new Error("quota exceeded");
    }
    entries.set(key, value);
  },
  removeItem: (key: string) => {
    entries.delete(key);
  },
  key: (index: number) => {
    if (failingRead) {
      throw new Error("storage unavailable");
    }
    return [...entries.keys()][index] ?? null;
  },
  get length() {
    if (failingRead) {
      throw new Error("storage unavailable");
    }
    return entries.size;
  }
};

(globalThis as { window?: unknown }).window = {
  localStorage: fakeStorage,
  get location() {
    const url = new URL(href);
    return { href, search: url.search, hash: url.hash, pathname: url.pathname };
  },
  history: {
    state: null,
    replaceState: (_state: unknown, _unused: string, url: string) => {
      replaced.push(url);
      href = new URL(url, href).href;
    }
  }
};

const {
  LOCALES,
  LOCALE_INIT_SCRIPT,
  LOCALE_STORAGE_KEY,
  QUIZ_SESSIONS_STORAGE_KEY,
  hasStoredQuizSession,
  isLocale,
  localeDirection,
  readInferredLocale,
  readLocaleResolution,
  removeLocaleParamFromUrl,
  resolveLocale,
  stripLocaleParam,
  writeLocale
} = await import("./locale.ts");

const reset = (url = "http://localhost:3000/") => {
  entries.clear();
  failingRead = false;
  failingWrite = false;
  href = url;
  replaced.length = 0;
};

test("two locales, French left to right, Hebrew right to left", () => {
  assert.deepEqual([...LOCALES], ["fr", "he"]);
  assert.equal(localeDirection("fr"), "ltr");
  assert.equal(localeDirection("he"), "rtl");
  assert.equal(LOCALE_STORAGE_KEY, "ajwords.v1.locale");
});

test("isLocale accepts only fr and he", () => {
  assert.equal(isLocale("fr"), true);
  assert.equal(isLocale("he"), true);
  for (const value of ["", "FR", "en", "he-IL", null, undefined, 1, {}]) {
    assert.equal(isLocale(value), false, String(value));
  }
});

// --- resolveLocale: the pure resolution order --------------------------------

test("a fresh device has no language: the language screen asks", () => {
  assert.deepEqual(resolveLocale({ stored: null, link: null, storageKeys: [] }), {
    locale: null,
    source: "none"
  });
});

test("the stored locale comes first", () => {
  assert.deepEqual(
    resolveLocale({ stored: "he", link: "fr", storageKeys: ["ajwords.v1.theme"] }),
    { locale: "he", source: "stored" }
  );
  assert.deepEqual(
    resolveLocale({ stored: "fr", link: "he", storageKeys: [] }),
    { locale: "fr", source: "stored" }
  );
});

test("a link beats an inferred language, never a stored one", () => {
  assert.deepEqual(
    resolveLocale({
      stored: null,
      link: "he",
      storageKeys: ["worddeck.v1.lists", "ajwords.v1.theme"]
    }),
    { locale: "he", source: "link" }
  );
  assert.deepEqual(
    resolveLocale({ stored: "fr", link: "he", storageKeys: ["ajwords.v1.locale"] }),
    { locale: "fr", source: "stored" }
  );
  // A link on a fresh device decides too.
  assert.deepEqual(resolveLocale({ stored: null, link: "fr", storageKeys: [] }), {
    locale: "fr",
    source: "link"
  });
});

test("an existing tester with a lone theme key is French, by inference", () => {
  assert.deepEqual(
    resolveLocale({ stored: null, link: null, storageKeys: ["ajwords.v1.theme"] }),
    { locale: "fr", source: "inferred" }
  );
});

test("an old inert key is enough to infer French", () => {
  for (const key of [
    "ajwords.v1.activityLog",
    "ajwords.v1.dailyGoal",
    "worddeck.v1.lists",
    "ajwords.v1.mockResults"
  ]) {
    assert.deepEqual(
      resolveLocale({ stored: null, link: null, storageKeys: ["unrelated", key] }),
      { locale: "fr", source: "inferred" },
      key
    );
  }
});

test("other sites' keys and the locale key itself infer nothing", () => {
  assert.deepEqual(
    resolveLocale({
      stored: "xx",
      link: null,
      storageKeys: [
        "ajwords.v1.locale",
        "ajwords.local-sw-reset",
        "ajwords.v2.theme",
        "other.v1.lists",
        "sb-auth-token"
      ]
    }),
    { locale: null, source: "none" }
  );
});

test("an invalid stored value and an invalid ?lang are ignored", () => {
  assert.deepEqual(
    resolveLocale({ stored: "en", link: "he", storageKeys: [] }),
    { locale: "he", source: "link" }
  );
  assert.deepEqual(
    resolveLocale({ stored: null, link: "HE", storageKeys: ["ajwords.v1.ui"] }),
    { locale: "fr", source: "inferred" }
  );
  assert.deepEqual(
    resolveLocale({ stored: "", link: "", storageKeys: [] }),
    { locale: null, source: "none" }
  );
});

// --- reading the browser ------------------------------------------------------

test("readLocaleResolution reads storage, then the URL", () => {
  reset("http://localhost:3000/?lang=he&list=amirnet-mots-01-v2#pair=abc");
  assert.deepEqual(readLocaleResolution(), { locale: "he", source: "link" });

  entries.set("ajwords.v1.locale", "fr");
  assert.deepEqual(readLocaleResolution(), { locale: "fr", source: "stored" });

  reset();
  entries.set("ajwords.v1.theme", "dark");
  assert.deepEqual(readLocaleResolution(), { locale: "fr", source: "inferred" });
  assert.equal(readInferredLocale(), "fr");
  // Inference writes nothing.
  assert.equal(entries.has(LOCALE_STORAGE_KEY), false);

  reset();
  assert.deepEqual(readLocaleResolution(), { locale: null, source: "none" });
  assert.equal(readInferredLocale(), null);
});

test("storage that throws on read: the link still decides, else the screen asks", () => {
  reset("http://localhost:3000/?lang=he");
  entries.set("ajwords.v1.locale", "fr");
  failingRead = true;
  assert.deepEqual(readLocaleResolution(), { locale: "he", source: "link" });

  reset();
  entries.set("ajwords.v1.theme", "dark");
  failingRead = true;
  assert.deepEqual(readLocaleResolution(), { locale: null, source: "none" });
  assert.equal(readInferredLocale(), null);
});

test("writeLocale stores the choice, and says when storage refuses it", () => {
  reset();
  assert.equal(writeLocale("he"), true);
  assert.equal(entries.get(LOCALE_STORAGE_KEY), "he");

  failingWrite = true;
  assert.equal(writeLocale("fr"), false);
  assert.equal(entries.get(LOCALE_STORAGE_KEY), "he");

  failingWrite = false;
  assert.equal(writeLocale("en" as never), false);
  assert.equal(entries.get(LOCALE_STORAGE_KEY), "he");
});

// --- ?lang= leaves the URL ----------------------------------------------------

test("stripLocaleParam drops lang and keeps every other parameter and the hash", () => {
  assert.equal(
    stripLocaleParam("http://localhost:3000/?lang=he&list=amirnet-mots-01-v2#pair=abc"),
    "/?list=amirnet-mots-01-v2#pair=abc"
  );
  assert.equal(
    stripLocaleParam("http://localhost:3000/?list=x&lang=xx&b=2"),
    "/?list=x&b=2"
  );
  assert.equal(stripLocaleParam("http://localhost:3000/?lang=fr"), "/");
  assert.equal(stripLocaleParam("http://localhost:3000/?list=x#pair=abc"), null);
  assert.equal(stripLocaleParam("http://localhost:3000/"), null);
});

test("removeLocaleParamFromUrl rewrites the address only when lang is there", () => {
  reset("http://localhost:3000/?lang=he&list=a#pair=abc");
  removeLocaleParamFromUrl();
  assert.deepEqual(replaced, ["/?list=a#pair=abc"]);

  removeLocaleParamFromUrl();
  assert.equal(replaced.length, 1);
});

// --- a link over an exercise in progress -------------------------------------

const SESSION = {
  listId: "list-1",
  mode: "written",
  questions: [{ itemId: "list-1-term-001", type: "written" }],
  attempts: [],
  index: 0,
  feedback: null,
  selectedAnswer: "",
  typedAnswer: "",
  updatedAt: "2026-12-13T00:00:00.000Z"
};
const SESSION_IN_PROGRESS = JSON.stringify({ "list-1:written": SESSION });

test("a link waits for confirmation over an inferred language with an exercise in progress", () => {
  const keys = [QUIZ_SESSIONS_STORAGE_KEY];
  assert.deepEqual(
    resolveLocale({ stored: null, link: "he", storageKeys: keys, quizSessions: SESSION_IN_PROGRESS }),
    { locale: "fr", source: "inferred", deferredLink: "he" }
  );
  // The same language as inferred: nothing to ask, the link is remembered.
  assert.deepEqual(
    resolveLocale({ stored: null, link: "fr", storageKeys: keys, quizSessions: SESSION_IN_PROGRESS }),
    { locale: "fr", source: "link" }
  );
  // A chosen language still wins over everything.
  assert.deepEqual(
    resolveLocale({ stored: "fr", link: "he", storageKeys: keys, quizSessions: SESSION_IN_PROGRESS }),
    { locale: "fr", source: "stored" }
  );
  // Nothing that would resume: the link decides at once.
  assert.deepEqual(
    resolveLocale({ stored: null, link: "he", storageKeys: keys, quizSessions: "{}" }),
    { locale: "he", source: "link" }
  );

  reset("http://localhost:3000/?lang=he");
  entries.set(QUIZ_SESSIONS_STORAGE_KEY, SESSION_IN_PROGRESS);
  assert.deepEqual(readLocaleResolution(), {
    locale: "fr",
    source: "inferred",
    deferredLink: "he"
  });
  // Reading writes nothing.
  assert.equal(entries.has(LOCALE_STORAGE_KEY), false);
});

test("hasStoredQuizSession is hasQuizSessionInProgress, restated without imports", async () => {
  const { hasQuizSessionInProgress } = await import("./quiz-session-storage.ts");
  const raws: Array<string | null> = [
    null,
    "",
    "{",
    "[]",
    "{}",
    "null",
    SESSION_IN_PROGRESS,
    JSON.stringify({ "other:written": SESSION }),
    JSON.stringify({ "list-1:written": { ...SESSION, questions: [] } }),
    JSON.stringify({ "list-1:written": { ...SESSION, questions: [{ type: "written" }] } }),
    JSON.stringify({ "list-1:written": { ...SESSION, questions: [null, { itemId: "a" }] } }),
    JSON.stringify({ "list-1:written": { ...SESSION, listId: 3 } }),
    JSON.stringify({
      "mock:amirnet:1:exam": {
        ...SESSION,
        listId: "mock:amirnet:1",
        mode: "exam",
        deadline: 1_900_000_000_000,
        pausedRemaining: 120_000
      }
    }),
    JSON.stringify({ broken: "x", "list-1:written": SESSION })
  ];
  for (const raw of raws) {
    reset();
    if (raw !== null) {
      entries.set(QUIZ_SESSIONS_STORAGE_KEY, raw);
    }
    assert.equal(hasStoredQuizSession(raw), hasQuizSessionInProgress(), String(raw));
  }
});

// --- the inline script applies the same resolution ----------------------------

interface ScriptRun {
  lang: string;
  dir: string;
}

const runInitScript = ({
  stored,
  link,
  keys,
  sessions,
  throwing = false
}: {
  stored?: string;
  link?: string;
  keys?: string[];
  sessions?: string;
  throwing?: boolean;
}): ScriptRun => {
  const items = new Map<string, string>();
  for (const key of keys ?? []) {
    items.set(key, "x");
  }
  if (sessions !== undefined) {
    items.set(QUIZ_SESSIONS_STORAGE_KEY, sessions);
  }
  if (stored !== undefined) {
    items.set("ajwords.v1.locale", stored);
  }
  const storage = {
    getItem: (key: string) => {
      if (throwing) {
        throw new Error("blocked");
      }
      return items.get(key) ?? null;
    },
    key: (index: number) => [...items.keys()][index] ?? null,
    get length() {
      if (throwing) {
        throw new Error("blocked");
      }
      return items.size;
    }
  };
  const documentElement = { lang: "fr", dir: "ltr" };
  const search = link === undefined ? "" : `?lang=${encodeURIComponent(link)}`;
  new Function("localStorage", "location", "document", LOCALE_INIT_SCRIPT)(
    storage,
    { search },
    { documentElement }
  );
  return documentElement;
};

test("LOCALE_INIT_SCRIPT agrees with resolveLocale on every case", () => {
  const cases: Array<{
    stored?: string;
    link?: string;
    keys?: string[];
    sessions?: string;
  }> = [
    {},
    { stored: "he" },
    { stored: "fr", link: "he" },
    { stored: "he", link: "fr", keys: ["ajwords.v1.theme"] },
    { link: "he" },
    { link: "fr" },
    { link: "he", keys: ["ajwords.v1.theme"] },
    { keys: ["ajwords.v1.theme"] },
    { keys: ["worddeck.v1.lists"] },
    { keys: ["ajwords.v1.dailyGoal", "other"] },
    { keys: ["other", "ajwords.local-sw-reset"] },
    { stored: "xx" },
    { stored: "xx", link: "yy", keys: ["ajwords.v1.ui"] },
    { stored: "xx", link: "he" },
    // A link over an inferred language with an exercise in progress waits for
    // the confirmation: no Hebrew flash before the dialog.
    { link: "he", sessions: SESSION_IN_PROGRESS },
    { link: "he", keys: ["ajwords.v1.theme"], sessions: SESSION_IN_PROGRESS },
    { link: "fr", sessions: SESSION_IN_PROGRESS },
    { stored: "fr", link: "he", sessions: SESSION_IN_PROGRESS },
    { link: "he", sessions: "{}" },
    { link: "he", sessions: "{" },
    { link: "he", sessions: JSON.stringify({ "other:written": SESSION }) },
    { link: "he", sessions: JSON.stringify({ "list-1:written": { ...SESSION, questions: [] } }) },
    { sessions: SESSION_IN_PROGRESS }
  ];

  for (const input of cases) {
    const storageKeys = [
      ...(input.keys ?? []),
      ...(input.stored !== undefined ? ["ajwords.v1.locale"] : []),
      ...(input.sessions !== undefined ? [QUIZ_SESSIONS_STORAGE_KEY] : [])
    ];
    const expected = resolveLocale({
      stored: input.stored ?? null,
      link: input.link ?? null,
      storageKeys,
      quizSessions: input.sessions ?? null
    }).locale;
    const run = runInitScript(input);
    const label = JSON.stringify(input);
    // With no locale, the document stays as the server rendered it.
    assert.equal(run.lang, expected ?? "fr", label);
    assert.equal(run.dir, expected === "he" ? "rtl" : "ltr", label);
  }
});

test("LOCALE_INIT_SCRIPT never throws when storage is blocked", () => {
  assert.deepEqual(runInitScript({ throwing: true }), { lang: "fr", dir: "ltr" });
  assert.deepEqual(runInitScript({ throwing: true, link: "he" }), {
    lang: "he",
    dir: "rtl"
  });
});

// The app's language: French (the original interface) or Hebrew. Chosen once
// on the language screen, remembered across visits, changeable later from the
// « Langue » control. Same shape as lib/exam-choice.ts and lib/theme.ts: pure
// and framework-free (no "@/..." runtime imports, testable under
// `node --test`), and it never throws — a storage failure only means the
// language lives in memory for the visit.
//
// Resolution, in this order (`resolveLocale`):
//   1. the stored locale (`ajwords.v1.locale`);
//   2. a `?lang=fr|he` link — unless it would change the inferred language
//      under an exercise in progress (`ajwords.v1.quizSessions`): the
//      inferred language then stays until the change is confirmed
//      (`deferredLink`), so nothing flashes the other way before the dialog;
//   3. inference: any other `ajwords.v1.*` / `worddeck.v1.*` key means an
//      existing French tester — French, and nothing is written;
//   4. otherwise no locale: the language screen asks.
// The key is written only on an explicit choice in the app, or when a link
// decided (rule 2). Never by inference.

export const LOCALES = ["fr", "he"] as const;

export type Locale = (typeof LOCALES)[number];

export type TextDirection = "ltr" | "rtl";

/** The language of the server render and of anything before a choice. */
export const DEFAULT_LOCALE: Locale = "fr";

export const LOCALE_DIRECTIONS: Readonly<Record<Locale, TextDirection>> = {
  fr: "ltr",
  he: "rtl"
};

export const LOCALE_STORAGE_KEY = "ajwords.v1.locale";

/** `…/?lang=he`: the link handed to Hebrew-speaking classmates. */
export const LOCALE_URL_PARAM = "lang";

/** Prefixes of every key Mila has ever written (the old name included). */
export const APP_STORAGE_PREFIXES = ["ajwords.v1.", "worddeck.v1."] as const;

export const isLocale = (value: unknown): value is Locale =>
  typeof value === "string" && (LOCALES as readonly string[]).includes(value);

export const localeDirection = (locale: Locale): TextDirection =>
  LOCALE_DIRECTIONS[locale];

/** Which rule decided: `none` means the language screen must ask. */
export type LocaleSource = "stored" | "link" | "inferred" | "none";

export interface LocaleResolution {
  locale: Locale | null;
  source: LocaleSource;
  /**
   * A `?lang=` link held back because an exercise is in progress under the
   * inferred language: the app asks before applying it. Absent otherwise.
   */
  deferredLink?: Locale;
}

export interface LocaleInputs {
  /** The raw value stored under `ajwords.v1.locale` (null when absent). */
  stored: unknown;
  /** The raw `?lang=` value of the URL (null when absent). */
  link: unknown;
  /** Every localStorage key (an empty list when storage is unreadable). */
  storageKeys: readonly string[];
  /** The raw value stored under `ajwords.v1.quizSessions` (null when absent). */
  quizSessions?: unknown;
}

/** lib/quiz-session-storage.ts stores the exercises in progress here. */
export const QUIZ_SESSIONS_STORAGE_KEY = "ajwords.v1.quizSessions";

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Whether the raw quiz-sessions value holds an exercise that would resume:
 * the same rule as `hasQuizSessionInProgress` (lib/quiz-session-storage.ts —
 * a session stored under its own `<listId>:<mode>` key with at least one
 * question), restated here without imports so that LOCALE_INIT_SCRIPT can
 * apply it too. lib/locale.test.ts checks that the two agree.
 */
export const hasStoredQuizSession = (raw: unknown): boolean => {
  if (typeof raw !== "string" || !raw) {
    return false;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!isPlainRecord(parsed)) {
    return false;
  }
  return Object.keys(parsed).some((key) => {
    const value = parsed[key];
    return (
      isPlainRecord(value) &&
      typeof value.listId === "string" &&
      typeof value.mode === "string" &&
      key === `${value.listId}:${value.mode}` &&
      Array.isArray(value.questions) &&
      value.questions.some(
        (question) => isPlainRecord(question) && typeof question.itemId === "string"
      )
    );
  });
};

/** True for a key of Mila's own data, other than the locale itself. */
const isOtherAppKey = (key: string) =>
  key !== LOCALE_STORAGE_KEY &&
  APP_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix));

/** The resolution order above, as a pure function of its inputs. */
export const resolveLocale = ({
  stored,
  link,
  storageKeys,
  quizSessions = null
}: LocaleInputs): LocaleResolution => {
  if (isLocale(stored)) {
    return { locale: stored, source: "stored" };
  }
  const inferred: Locale | null = storageKeys.some(isOtherAppKey) ? "fr" : null;
  if (isLocale(link)) {
    if (inferred && inferred !== link && hasStoredQuizSession(quizSessions)) {
      return { locale: inferred, source: "inferred", deferredLink: link };
    }
    return { locale: link, source: "link" };
  }
  if (inferred) {
    return { locale: inferred, source: "inferred" };
  }
  return { locale: null, source: "none" };
};

const readStoredItem = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const readStorageKeys = (): string[] => {
  try {
    const storage = window.localStorage;
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key !== null) {
        keys.push(key);
      }
    }
    return keys;
  } catch {
    return [];
  }
};

const readLinkLocale = (): string | null => {
  try {
    return new URLSearchParams(window.location.search).get(LOCALE_URL_PARAM);
  } catch {
    return null;
  }
};

/** Resolves the language from the browser: storage, then the URL. */
export const readLocaleResolution = (): LocaleResolution => {
  if (typeof window === "undefined") {
    return { locale: null, source: "none" };
  }
  return resolveLocale({
    stored: readStoredItem(LOCALE_STORAGE_KEY),
    link: readLinkLocale(),
    storageKeys: readStorageKeys(),
    quizSessions: readStoredItem(QUIZ_SESSIONS_STORAGE_KEY)
  });
};

/**
 * The language existing data implies, ignoring the stored locale and the
 * link: "fr" for a device that already holds Mila data, else null.
 */
export const readInferredLocale = (): Locale | null =>
  typeof window === "undefined"
    ? null
    : resolveLocale({ stored: null, link: null, storageKeys: readStorageKeys() })
        .locale;

/**
 * Remembers `locale`. Returns false when storage refuses the write: the
 * caller keeps the language in memory for the visit instead.
 */
export const writeLocale = (locale: Locale): boolean => {
  if (typeof window === "undefined" || !isLocale(locale)) {
    return false;
  }
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    return true;
  } catch {
    return false;
  }
};

/**
 * `url` (path, query and hash) without its `lang` parameter, every other
 * parameter (`?list=`) and the hash (`#pair=`) kept as they are; null when
 * there is no `lang` parameter to remove.
 */
export const stripLocaleParam = (url: string): string | null => {
  try {
    const parsed = new URL(url, "http://localhost");
    if (!parsed.searchParams.has(LOCALE_URL_PARAM)) {
      return null;
    }
    parsed.searchParams.delete(LOCALE_URL_PARAM);
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
};

/** Drops `?lang=` from the address bar once the app has read it. */
export const removeLocaleParamFromUrl = (): void => {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const next = stripLocaleParam(window.location.href);
    if (next !== null) {
      // `null` state, like writePreferredListId in VocabularyApp: Next's
      // router patches replaceState and adopts the new URL only when the state
      // is not its own, so it never puts `lang` back on a later navigation.
      window.history.replaceState(null, "", next);
    }
  } catch {
    // Cosmetic: a `lang` left in the URL is read the same way next time.
  }
};

/** Sets `<html lang dir>`; with no locale, the document stays French. */
export const applyDocumentLocale = (locale: Locale | null): void => {
  if (typeof document === "undefined") {
    return;
  }
  const resolved = locale ?? DEFAULT_LOCALE;
  document.documentElement.lang = resolved;
  document.documentElement.dir = localeDirection(resolved);
};

/**
 * Inline <script> run before the first paint (app/layout.tsx, and its own
 * copy in app/global-error.tsx), so a Hebrew page never flashes left to right.
 * Applies exactly `resolveLocale`, `?lang=` included, which cannot be imported
 * there: it runs before any bundle. lib/locale.test.ts runs it against the
 * same cases as `resolveLocale`. With no locale it leaves the document as the
 * server rendered it, lang="fr" dir="ltr".
 */
export const LOCALE_INIT_SCRIPT = `(function(){try{var L=${JSON.stringify(
  LOCALES
)},D=${JSON.stringify(LOCALE_DIRECTIONS)},K=${JSON.stringify(
  LOCALE_STORAGE_KEY
)},S=${JSON.stringify(QUIZ_SESSIONS_STORAGE_KEY)},P=${JSON.stringify(
  APP_STORAGE_PREFIXES
)},l=null,f=null,s=null,q=null,i,j,k;var ok=function(v){return typeof v==="string"&&L.indexOf(v)!==-1;};var rec=function(v){return typeof v==="object"&&v!==null&&!Array.isArray(v);};var busy=function(){var r=null,o,n,x,y,z;try{r=localStorage.getItem(S);}catch(e){}if(typeof r!=="string"||!r){return false;}try{o=JSON.parse(r);}catch(e){return false;}if(!rec(o)){return false;}n=Object.keys(o);for(x=0;x<n.length;x++){y=o[n[x]];if(rec(y)&&typeof y.listId==="string"&&typeof y.mode==="string"&&n[x]===y.listId+":"+y.mode&&Array.isArray(y.questions)){for(z=0;z<y.questions.length;z++){if(rec(y.questions[z])&&typeof y.questions[z].itemId==="string"){return true;}}}}return false;};try{s=localStorage.getItem(K);}catch(e){}if(ok(s)){l=s;}else{try{for(i=0;i<localStorage.length&&!f;i++){k=localStorage.key(i);if(typeof k==="string"&&k!==K){for(j=0;j<P.length;j++){if(k.indexOf(P[j])===0){f="fr";break;}}}}}catch(e){}try{q=new URLSearchParams(location.search).get(${JSON.stringify(
  LOCALE_URL_PARAM
)});}catch(e){}if(ok(q)){l=(f&&f!==q&&busy())?f:q;}else{l=f;}}if(l){var h=document.documentElement;h.lang=l;h.dir=D[l];}}catch(e){}})();`;

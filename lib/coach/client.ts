// The coach's calls: a simulated one, and the real one through Firebase AI
// Logic. Nothing here loads Firebase until a live call is made.
//
// `askCoach` is the one door for the interface: kept explanation, agreement,
// daily limit, call, check.

import { APP_CHECK_SITE_KEY, FIREBASE_CONFIG } from "../account/firebase-config.ts";
import { checkExplanation } from "./check.ts";
import { coachInstruction, toPayload, verdictsFor, type CoachRequest } from "./prompt.ts";
import {
  coachCacheKey,
  hasCoachConsent,
  readCoachCache,
  returnCoachCall,
  takeCoachCall,
  writeCoachCache,
  type CoachExplanation,
  type CoachStore
} from "./store.ts";

/**
 * The only place that names the model. Flash-Lite: two short sentences need
 * speed, not reasoning, and it accepts the MINIMAL thinking level.
 */
export const COACH_MODEL = "gemini-3.5-flash-lite";
/** From the tap to the answer, App Check included. */
export const COACH_TIMEOUT_MS = 12_000;
/** 55 words of Hebrew in JSON take about 200; a cut answer fails the check. */
export const COACH_MAX_TOKENS = 500;

export type CoachError = "quota" | "offline" | "app-check" | "other";

export type CoachReply = { ok: true; raw: string } | { ok: false; error: CoachError };

export interface CoachTransport {
  /** True: « Réponse simulée » must be shown, and nothing leaves the device. */
  simulated: boolean;
  send: (request: CoachRequest, typed: boolean) => Promise<CoachReply>;
}

// — Simulated ——————————————————————————————————————————————————

export const MOCK_SCENARIOS = [
  "erreur",
  "acceptable",
  "rien",
  "refused",
  "quota",
  "offline",
  "app-check",
  "other"
] as const;
export type MockScenario = (typeof MOCK_SCENARIOS)[number];

/** Set by hand in the browser of a preview; read in mock mode only. */
export const MOCK_SCENARIO_KEY = "mila.coach.mock";

export const readMockScenario = (store: CoachStore | null): MockScenario => {
  try {
    const saved = store?.getItem(MOCK_SCENARIO_KEY);
    return MOCK_SCENARIOS.find((scenario) => scenario === saved) ?? "erreur";
  } catch {
    return "erreur";
  }
};

const MOCK_QUOTE_WORDS = 6;
const quotable = (text: string) =>
  !/[$`=«»"]/.test(text) && text.split(/\s+/).length <= MOCK_QUOTE_WORDS;

const mockWhy = ({ answer, question, language }: CoachRequest, acceptable: boolean): string => {
  const quoted = quotable(answer) && quotable(question);
  if (language === "he") {
    if (acceptable) return "שתי התשובות אומרות כאן אותו דבר, במילים שונות.";
    return quoted
      ? `"${answer}" לא מתאים כאן ל"${question}": מדובר בשני מושגים נפרדים.`
      : "התשובה שנבחרה מתארת מצב אחר מזה שמופיע בשאלה.";
  }
  if (acceptable) return "Les deux réponses disent ici la même chose, avec une formulation différente.";
  return quoted
    ? `« ${answer} » ne correspond pas à « ${question} » : ce sont deux notions distinctes.`
    : "Ta réponse décrit une autre situation que celle de la question.";
};

const mockReply = (scenario: MockScenario, request: CoachRequest, typed: boolean): CoachReply => {
  const answer = (verdict: string, why: string): CoachReply => ({
    ok: true,
    raw: JSON.stringify({ verdict, why, tip: "" })
  });
  switch (scenario) {
    case "erreur":
      return answer("erreur", mockWhy(request, false));
    case "acceptable":
      return typed ? answer("acceptable", mockWhy(request, true)) : answer("erreur", mockWhy(request, false));
    case "rien":
      return answer("rien", "");
    case "refused":
      // A real refusal: the check must be the one to reject it.
      return answer("erreur", "Selon https://example.com, la règle est x = 98765.");
    default:
      return { ok: false, error: scenario };
  }
};

export const createMockTransport = ({
  scenario = () => "erreur",
  delayMs = 700
}: { scenario?: () => MockScenario; delayMs?: number } = {}): CoachTransport => ({
  simulated: true,
  send: async (request, typed) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return mockReply(scenario(), request, typed);
  }
});

// — Live ———————————————————————————————————————————————————————

/** What `navigator`, fetch, App Check and the AI SDK throw, in four words. */
export const classifyCoachError = (error: unknown, online = true): CoachError => {
  if (!online) return "offline";
  const { message = "", code = "", customErrorData } = (error ?? {}) as {
    message?: string;
    code?: string;
    customErrorData?: { status?: number };
  };
  const status = customErrorData?.status;
  const text = `${code} ${message}`;
  // Before App Check: its own « no network » error names it too.
  if (/fetch-network-error|failed to fetch|fetch failed|networkerror|load failed/i.test(text)) {
    return "offline";
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/.test(text)) return "quota";
  if (status === 401 || /app ?check|recaptcha/i.test(text)) return "app-check";
  return "other";
};

export interface FirebaseModules {
  app: Pick<typeof import("firebase/app"), "getApps" | "initializeApp">;
  ai: Pick<
    typeof import("firebase/ai"),
    "getAI" | "getGenerativeModel" | "GoogleAIBackend" | "Schema" | "ThinkingLevel"
  >;
  appCheck: Pick<
    typeof import("firebase/app-check"),
    "initializeAppCheck" | "ReCaptchaEnterpriseProvider"
  >;
}

const loadFirebase = async (): Promise<FirebaseModules> => {
  const [app, ai, appCheck] = await Promise.all([
    import("firebase/app"),
    import("firebase/ai"),
    import("firebase/app-check")
  ]);
  return { app, ai, appCheck };
};

/**
 * An app of its own, never the account's. The AI SDK adds the ID token of
 * whoever is signed in on its app to every request, and that token holds the
 * student's name and e-mail address: « sans ton nom » would be false.
 */
const COACH_APP_NAME = "mila-coach";

const startLive = ({ app, ai, appCheck }: FirebaseModules, siteKey: string) => {
  const coachApp =
    app.getApps().find(({ name }) => name === COACH_APP_NAME) ??
    app.initializeApp(FIREBASE_CONFIG, COACH_APP_NAME);
  appCheck.initializeAppCheck(coachApp, {
    provider: new appCheck.ReCaptchaEnterpriseProvider(siteKey),
    // Tokens are asked for one call at a time, so there is none to refresh.
    isTokenAutoRefreshEnabled: false
  });
  const service = ai.getAI(coachApp, {
    backend: new ai.GoogleAIBackend(),
    useLimitedUseAppCheckTokens: true
  });
  return (typed: boolean) =>
    ai.getGenerativeModel(
      service,
      {
        model: COACH_MODEL,
        systemInstruction: coachInstruction(typed),
        // No temperature: Gemini 3 and later ignore it.
        generationConfig: {
          maxOutputTokens: COACH_MAX_TOKENS,
          responseMimeType: "application/json",
          responseSchema: ai.Schema.object({
            properties: {
              verdict: ai.Schema.enumString({ enum: verdictsFor(typed) }),
              why: ai.Schema.string(),
              tip: ai.Schema.string()
            }
          }),
          thinkingConfig: { thinkingLevel: ai.ThinkingLevel.MINIMAL }
        }
      },
      { timeout: COACH_TIMEOUT_MS }
    );
};

export const createLiveTransport = ({
  siteKey = APP_CHECK_SITE_KEY,
  load = loadFirebase,
  isOnline = () => typeof navigator === "undefined" || navigator.onLine !== false,
  timeoutMs = COACH_TIMEOUT_MS
}: {
  siteKey?: string;
  load?: () => Promise<FirebaseModules>;
  isOnline?: () => boolean;
  timeoutMs?: number;
} = {}): CoachTransport => {
  let started: Promise<ReturnType<typeof startLive>> | null = null;
  return {
    simulated: false,
    send: async (request, typed) => {
      // Without a key Google refuses every call: do not even load Firebase.
      if (!siteKey) return { ok: false, error: "app-check" };
      if (!isOnline()) return { ok: false, error: "offline" };

      // The SDK's own timeout stops at the response headers and does not
      // cover the App Check exchange; this one covers the whole wait.
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const expired = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("coach timeout"));
        }, timeoutMs);
      });
      const call = async () => {
        started ??= load().then((modules) => startLive(modules, siteKey));
        const modelFor = await started.catch((error) => {
          // A chunk that failed to load must be asked for again next time.
          started = null;
          throw error;
        });
        const { response } = await modelFor(typed).generateContent(toPayload(request), {
          signal: controller.signal
        });
        return response.text();
      };
      try {
        return { ok: true, raw: await Promise.race([call(), expired]) };
      } catch (error) {
        return { ok: false, error: classifyCoachError(error, isOnline()) };
      } finally {
        clearTimeout(timer);
      }
    }
  };
};

// — The one door ————————————————————————————————————————————————

export type CoachOutcome =
  /** `verdict` is « erreur » or « acceptable ». */
  | { kind: "explanation"; explanation: CoachExplanation; simulated: boolean }
  /** « Pas d'explication fiable pour cette carte. » */
  | { kind: "nothing"; simulated: boolean }
  /** Ask for the agreement, save it (giveCoachConsent), then call again. */
  | { kind: "consent" }
  | { kind: "limit" }
  | { kind: "error"; error: CoachError; simulated: boolean };

export interface CoachContext {
  transport: CoachTransport;
  store: CoachStore | null;
  /** The signed-in account's id. Stays on the device. */
  owner: string;
  /** Local day, YYYY-MM-DD. */
  today: string;
}

const outcomeOf = (explanation: CoachExplanation, simulated: boolean): CoachOutcome =>
  explanation.verdict === "rien"
    ? { kind: "nothing", simulated }
    : { kind: "explanation", explanation, simulated };

export const askCoach = async (
  request: CoachRequest,
  typed: boolean,
  { transport, store, owner, today }: CoachContext
): Promise<CoachOutcome> => {
  const { simulated } = transport;
  const key = coachCacheKey(request, typed);
  // A simulated answer is never kept, nor hidden by a kept one: the live coach
  // must not show it later.
  const kept = simulated ? null : readCoachCache(store, key);
  if (kept) return outcomeOf(kept, false);

  if (!hasCoachConsent(store, owner)) return { kind: "consent" };
  if (!simulated && !takeCoachCall(store, owner, today)) return { kind: "limit" };

  const reply = await transport.send(request, typed);
  if (!reply.ok) {
    // « other » stays counted: a timed-out call may have been served.
    if (!simulated && reply.error !== "other") returnCoachCall(store, owner, today);
    return { kind: "error", error: reply.error, simulated };
  }
  const checked = checkExplanation(reply.raw, request, typed);
  if (!checked.ok) return { kind: "nothing", simulated };
  if (!simulated) writeCoachCache(store, key, checked.explanation);
  return outcomeOf(checked.explanation, simulated);
};

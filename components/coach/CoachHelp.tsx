"use client";

// The help under a wrong answer (docs/superpowers/specs/2026-12-31-mila-ia-design.md §7):
//
// - CoachMeaning: the word chosen is another card's answer, so its meaning is
//   shown at once. No AI, no account, no network.
// - CoachWhy: « Demander au coach », then the agreement, the wait and the explanation.
//
// Which one, if any, is decided by `coachDecision` (lib/coach/eligibility.ts),
// called by components/QuizRunner.tsx. CoachWhy sits BELOW « Suivant »: an
// explanation arriving late cannot push that button away, and the page scrolls
// only as far as it stays on screen.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MessageCircleQuestion } from "lucide-react";
import { Isolate } from "@/components/Isolate";
import { LegalLink } from "@/components/LegalLink";
import { RichText } from "@/components/RichText";
import { TaggedText } from "@/components/TaggedText";
import { Button, Modal } from "@/components/ui";
import type { ReportDoc } from "@/lib/account/model";
import type { CoachError, CoachOutcome } from "@/lib/coach/client";
import type { CoachQuestion, CoachMeaning as Meaning } from "@/lib/coach/eligibility";
import { COACH_MODE } from "@/lib/features";
import { useLocale, useMessages } from "@/lib/i18n/context";
import { useCardDir } from "@/lib/useCardDir";
import styles from "./coach.module.css";

export type CoachReport = Omit<ReportDoc, "updatedAt">;

/** What QuizRunner's `coach` prop asks of the app. Absent: no help at all. */
export interface CoachHooks {
  /** The signed-in account's id; null: « Connecte-toi… ». Stays on the device. */
  owner: string | null;
  /**
   * Once per help given: « list » is a meaning shown without the AI; « mock »
   * and « live » are calls that really left (a kept explanation is none).
   */
  onCoach: (source: "list" | "mock" | "live") => void;
  /** « Signaler ». False: not saved, and the student is told. */
  onReport: (report: CoachReport) => Promise<boolean>;
  /** Pressed « Se connecter »; called from the press itself (a popup needs it). */
  onSignIn: () => void;
}

export function CoachMeaning({
  meanings,
  onShown
}: {
  meanings: Meaning[];
  onShown: () => void;
}) {
  const messages = useMessages();
  const dirOf = useCardDir();
  const told = useRef(false);

  useEffect(() => {
    if (!told.current) {
      told.current = true;
      onShown();
    }
  }, [onShown]);

  // Each side is a bidi isolate of its own, on the French page too.
  const side = (text: string) => (
    <Isolate text={text}>
      <span dir={dirOf(text)}>
        <RichText text={text} />
      </span>
    </Isolate>
  );

  return (
    <div className={styles.meaning}>
      <TaggedText
        text={messages.coach.meaning}
        tags={{
          1: () =>
            meanings.map(({ cardId, term, meaning }) => (
              <span key={cardId} className={styles.pair}>
                <strong>{side(term)}</strong>, {side(meaning)}
              </span>
            ))
        }}
      />
    </div>
  );
}

type Phase =
  | { kind: "idle" }
  | { kind: "sign-in" }
  | { kind: "waiting" }
  | { kind: "limit"; count: number }
  | Exclude<CoachOutcome, { kind: "limit" }>;

/** Errors worth another tap; without App Check the next one fails as well. */
const canRetry = (error: CoachError): boolean => error !== "app-check";

const EDGE = 16;

/**
 * Brings the end of the help into view, but never so far that `next` leaves
 * the screen.
 */
const reveal = (panel: HTMLElement, next: HTMLElement | null) => {
  const hidden = panel.getBoundingClientRect().bottom + EDGE - window.innerHeight;
  const room = next ? next.getBoundingClientRect().top - EDGE : hidden;
  const distance = Math.min(hidden, room);
  if (distance > 0) {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollBy({ top: distance, behavior: still ? "auto" : "smooth" });
  }
};

/**
 * Mount one per question and per account (a `key` made of both): leaving the
 * question unmounts it, and an answer still on its way is then dropped.
 */
export function CoachWhy({
  decision,
  hooks,
  listId,
  cardId,
  nextButton
}: {
  decision: CoachQuestion;
  hooks: CoachHooks;
  /** « local » for a list made in the app: its id stays on the device. */
  listId: string;
  cardId: string;
  /** « Suivant », which takes the focus back once there is an answer. */
  nextButton: () => HTMLElement | null;
}) {
  const messages = useMessages();
  const texts = messages.coach;
  const locale = useLocale();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [agreed, setAgreed] = useState({ google: false, adult: false });
  const [reporting, setReporting] = useState<"no" | "sending" | "done" | "failed">("no");
  const panelRef = useRef<HTMLDivElement>(null);
  /** The call whose answer is still wanted. */
  const runRef = useRef(0);

  useEffect(
    () => () => {
      runRef.current += 1;
    },
    []
  );

  const { owner } = hooks;
  const { request, typed } = decision;

  const askNow = async (afterAgreement = false) => {
    if (!owner) {
      setPhase({ kind: "sign-in" });
      return;
    }
    if (phase.kind === "waiting") {
      return;
    }
    const run = (runRef.current += 1);
    setPhase({ kind: "waiting" });
    let result: Phase;
    try {
      const [{ ask, agree }, { COACH_DAILY_LIMIT }] = await Promise.all([
        import("./ask"),
        import("@/lib/coach/store")
      ]);
      if (run !== runRef.current) {
        return;
      }
      if (afterAgreement && !agree(owner)) {
        // Not kept, so nothing may be sent (storage full or blocked).
        result = { kind: "error", error: "app-check", simulated: false };
      } else {
        const outcome = await ask(request, typed, owner, () =>
          hooks.onCoach(COACH_MODE === "live" ? "live" : "mock")
        );
        result = outcome.kind === "limit" ? { kind: "limit", count: COACH_DAILY_LIMIT } : outcome;
      }
    } catch {
      // The code of the coach itself could not be loaded.
      result = {
        kind: "error",
        error: navigator.onLine === false ? "offline" : "other",
        simulated: false
      };
    }
    if (run === runRef.current) {
      setPhase(result);
    }
  };

  // Something was answered: « Suivant » gets the focus if the tapped button is
  // gone with it, and the text is brought into view.
  const nextButtonRef = useRef(nextButton);
  useEffect(() => {
    nextButtonRef.current = nextButton;
  });
  useEffect(() => {
    if (["idle", "waiting", "consent"].includes(phase.kind) || !panelRef.current) {
      return;
    }
    const next = nextButtonRef.current();
    if (document.activeElement === document.body) {
      next?.focus({ preventScroll: true });
    }
    reveal(panelRef.current, next);
  }, [phase, reporting]);

  const report = async (why: string, tip: string) => {
    if (reporting === "sending") {
      return;
    }
    setReporting("sending");
    const saved = await hooks
      .onReport({
        listId,
        cardId,
        answer: request.answer,
        why: [why, tip].filter(Boolean).join("\n")
      })
      .catch(() => false);
    setReporting(saved ? "done" : "failed");
  };

  // The model writes in the language of the page: its direction is known.
  const textDir = locale === "he" ? "rtl" : "ltr";

  const said = (): ReactNode => {
    switch (phase.kind) {
      case "sign-in":
        return <p>{texts.signIn.lead}</p>;
      case "limit":
        return <p>{texts.limit(phase.count)}</p>;
      case "error":
        return <p>{texts.errors[phase.error]}</p>;
      case "nothing":
        return <p>{texts.nothing}</p>;
      case "explanation": {
        const { verdict, why, tip } = phase.explanation;
        return (
          <>
            {verdict === "acceptable" ? (
              <p className={styles.acceptable}>{texts.acceptable}</p>
            ) : null}
            {/* Never HTML: <RichText> draws the formulas and code of the card
                (lib/coach/check.ts refuses any other) and the rest as text. */}
            <p dir={textDir}>
              <RichText text={why} />
            </p>
            {tip ? (
              <p className={styles.tip} dir={textDir}>
                <span className={styles.tipLabel}>{texts.tip}</span>
                <RichText text={tip} />
              </p>
            ) : null}
          </>
        );
      }
      default:
        return null;
    }
  };

  const waiting = phase.kind === "waiting";
  const showsAsk =
    waiting ||
    phase.kind === "idle" ||
    phase.kind === "consent" ||
    (phase.kind === "error" && canRetry(phase.error));

  // The preview's coach is not the real one: said beside all it says.
  const simulated =
    COACH_MODE === "mock" && !["idle", "sign-in", "consent"].includes(phase.kind);

  return (
    <div className={styles.why} ref={panelRef}>
      <p className={styles.name}>
        <MessageCircleQuestion size={20} aria-hidden="true" />
        {texts.name}
      </p>
      {/* Mounted from the start, or its first text would not be announced. */}
      <div className={styles.said} aria-live="polite">
        {said()}
      </div>

      {phase.kind === "sign-in" ? (
        <Button variant="secondary" size="sm" onClick={hooks.onSignIn}>
          {texts.signIn.action}
        </Button>
      ) : null}

      {showsAsk ? (
        <Button
          className={styles.ask}
          variant="secondary"
          // Not `disabled`, which would throw the focus away during the wait.
          aria-disabled={waiting || undefined}
          onClick={() => void askNow()}
        >
          {waiting ? texts.waiting : texts.ask}
        </Button>
      ) : null}

      {phase.kind === "explanation" || simulated ? (
        <div className={styles.foot}>
          {simulated ? <p className={styles.simulated}>{texts.simulated}</p> : null}
          {phase.kind === "explanation" ? (
            <>
              <p>{texts.byAi}</p>
              {reporting !== "done" ? (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-disabled={reporting === "sending" || undefined}
                  onClick={() => void report(phase.explanation.why, phase.explanation.tip)}
                >
                  {texts.report.action}
                </Button>
              ) : null}
              <p role="status">
                {reporting === "done"
                  ? texts.report.done
                  : reporting === "failed"
                    ? texts.report.failed
                    : null}
              </p>
            </>
          ) : null}
        </div>
      ) : null}

      <Modal
        open={phase.kind === "consent"}
        title={texts.consent.title}
        onClose={() => setPhase({ kind: "idle" })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPhase({ kind: "idle" })}>
              {texts.consent.cancel}
            </Button>
            <Button
              disabled={!agreed.google || !agreed.adult}
              onClick={() => void askNow(true)}
            >
              {texts.consent.confirm}
            </Button>
          </>
        }
      >
        <p className={styles.lead}>{texts.consent.lead}</p>
        <p className={styles.lead}>
          {texts.consent.reuse}{" "}
          <TaggedText
            text={messages.legal.more}
            tags={{ 1: (label) => <LegalLink>{label}</LegalLink> }}
          />
        </p>
        {(["google", "adult"] as const).map((box) => (
          <label key={box} className={styles.box}>
            <input
              type="checkbox"
              checked={agreed[box]}
              onChange={(event) => {
                const { checked } = event.target;
                setAgreed((value) => ({ ...value, [box]: checked }));
              }}
            />
            {texts.consent[box]}
          </label>
        ))}
      </Modal>
    </div>
  );
}

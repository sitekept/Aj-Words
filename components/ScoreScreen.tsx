"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  ListChecks,
  RotateCcw,
  X,
  XCircle
} from "lucide-react";
import { Confetti } from "@/components/Confetti";
import { Button, IconButton } from "@/components/ui";
import { MOCK_SCORE_MAX, estimateMockScore } from "@/lib/mock-exam";
import { encouragementFor } from "@/lib/motivation";
import type { QuizAttempt, QuizMode, VocabularyItem, WordList } from "@/types/vocabulary";

interface ScoreScreenProps {
  attempts: QuizAttempt[];
  list: WordList;
  mode: QuizMode;
  onBack: () => void;
  onRepeat: () => void;
  /** Timed exam mode: questions the clock cut off (no attempt exists). */
  unanswered?: number;
  /** True right after the exam clock ran out (not when reviewing history). */
  timedOut?: boolean;
  /** A run that just ended (confetti), not a result reopened from history. */
  celebrate?: boolean;
  /**
   * The cards already mastered when the run began, when known (a fresh run):
   * the words it moved to mastered are the attempted ones mastered now but
   * not in here. Null hides the « +N mots acquis » line.
   */
  masteredAtStart?: ReadonlySet<string> | null;
}

// Labels only: the keys are persisted QuizMode / QuizQuestionType values.
const modeLabels: Record<QuizMode, string> = {
  written: "Quiz écrit",
  choice: "Choix multiple",
  mixed: "Test mixte",
  test: "Me tester",
  "full-review": "Révision complète",
  exam: "Chrono examen",
  "mock-exam": "Examen de test"
};

const questionTypeLabels = {
  written: "Écrit",
  choice: "Choix multiple"
};

// A word for the result, from the score. Only from LOW_SCORE_THRESHOLD up
// (lib/motivation.ts): below it, the screen shows an encouragement instead.
const rewardHeadline = (percent: number): string =>
  percent >= 90
    ? "Impressionnant !"
    : percent >= 70
      ? "Très beau travail !"
      : "Bien joué, ça progresse !";

// What the user answered, as the score shows it: an admitted « je ne sais
// pas » is told apart from an empty answer.
const answerLabel = (attempt: QuizAttempt): string =>
  attempt.dontKnow ? "Je ne sais pas" : attempt.userAnswer || "Pas de réponse";

export function ScoreScreen({
  attempts,
  list,
  mode,
  onBack,
  onRepeat,
  unanswered = 0,
  timedOut = false,
  celebrate = false,
  masteredAtStart = null
}: ScoreScreenProps) {
  const correct = attempts.filter((attempt) => attempt.isCorrect);
  const mistakes = attempts.filter((attempt) => !attempt.isCorrect);
  // In an exam series an unanswered question is a lost point, as on the day.
  const questionTotal = attempts.length + unanswered;
  const percent = questionTotal
    ? Math.round((correct.length / questionTotal) * 100)
    : 0;
  // The list already carries this run's progress (each attempt was recorded
  // as it was finalized), so « acquis » here is the status after the run.
  const listMastered =
    list.items.length > 0 && list.items.every((item) => item.status === "mastered");
  const newlyMastered = useMemo(() => {
    if (!masteredAtStart) {
      return 0;
    }
    const attemptedIds = new Set(attempts.map((attempt) => attempt.itemId));
    return list.items.filter(
      (item) =>
        attemptedIds.has(item.id) &&
        item.status === "mastered" &&
        !masteredAtStart.has(item.id)
    ).length;
  }, [attempts, list.items, masteredAtStart]);
  const unansweredLabel = `${unanswered} ${
    unanswered <= 1 ? "question non répondue" : "questions non répondues"
  }`;
  // « Examen de test »: an estimated grade on the 50–150 scale, unanswered
  // questions counted as missed. It lives in this screen only — nothing was
  // saved, so once the student leaves it is gone.
  const isMockExam = mode === "mock-exam";
  const mockScore = isMockExam ? estimateMockScore(correct.length, questionTotal) : null;
  // Below LOW_SCORE_THRESHOLD: no confetti and no headline, a word of
  // encouragement and a concrete next step instead. The phrase is drawn once
  // per screen (the roll is kept in state), so a re-render never swaps it.
  const [encouragementRoll] = useState(() => Math.random());
  const encouragement = encouragementFor(percent, () => encouragementRoll);
  const encouragementNudge = mistakes.length
    ? isMockExam
      ? "Repasse les mots à revoir plus bas, puis retente un examen avec «\u00a0Recommencer\u00a0»."
      : "Repasse les mots à revoir plus bas, puis relance une série avec «\u00a0Recommencer\u00a0»."
    : unanswered
      ? "Le temps a manqué : n’hésite pas à passer une question difficile avec «\u00a0Je ne sais pas\u00a0»."
      : null;
  const resultWords = encouragement ? (
    <div className="score-encouragement">
      <p className="score-encouragement-phrase">{encouragement}</p>
      {encouragementNudge ? (
        <p className="score-encouragement-nudge">{encouragementNudge}</p>
      ) : null}
    </div>
  ) : (
    <p className="score-reward">{rewardHeadline(percent)}</p>
  );
  const correctSummary = `${correct.length} bonne${correct.length > 1 ? "s" : ""} réponse${
    correct.length > 1 ? "s" : ""
  } sur ${questionTotal}`;

  // The quiz view (and its live region) is gone by the time the clock runs
  // out, so time-up is announced from here. Filled after mount, not in the
  // first commit: a live region created together with its text is not
  // reliably read.
  const [timeUpAnnouncement, setTimeUpAnnouncement] = useState("");
  useEffect(() => {
    if (!timedOut) {
      return;
    }
    const timeout = window.setTimeout(
      () =>
        setTimeUpAnnouncement(
          `Temps écoulé. ${correct.length} sur ${questionTotal}, ${unansweredLabel}.${
            mockScore !== null ? ` Score estimé : ${mockScore} sur ${MOCK_SCORE_MAX}.` : ""
          }`
        ),
      150
    );
    return () => window.clearTimeout(timeout);
    // Announced once, for the run that just ended.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timedOut]);

  const reviewWords = useMemo(() => {
    const seen = new Set<string>();
    return mistakes
      .map((attempt) => list.items.find((item) => item.id === attempt.itemId))
      .filter((item): item is VocabularyItem => {
        if (!item || seen.has(item.id)) {
          return false;
        }
        seen.add(item.id);
        return true;
      });
  }, [list.items, mistakes]);

  const progressInsights = useMemo(() => {
    const attemptedIds = new Set(attempts.map((attempt) => attempt.itemId));
    const correctIds = new Set(
      attempts
        .filter((attempt) => attempt.isCorrect)
        .map((attempt) => attempt.itemId)
    );
    const attemptedWords = list.items.filter((item) => attemptedIds.has(item.id));

    return {
      frequentErrors: attemptedWords
        .filter((item) => item.wrongStreak > 0 || item.wrongCount >= 2)
        .sort((first, second) => second.wrongCount - first.wrongCount)
        .slice(0, 4),
      learningWords: attemptedWords
        .filter((item) => item.status === "learning")
        .sort((first, second) => second.wrongStreak - first.wrongStreak)
        .slice(0, 4),
      masteredWords: attemptedWords
        .filter((item) => item.status === "mastered" && correctIds.has(item.id))
        .slice(0, 4)
    };
  }, [attempts, list.items]);

  return (
    <section className="study-view score-view" aria-labelledby="score-title">
      <header className="study-header">
        <IconButton className="study-exit" label="Quitter l'exercice" onClick={onBack}>
          <X size={20} aria-hidden="true" />
        </IconButton>
        {/* Kept for assistive technology (the h1 names the view); on screen the
            score ring below says it. */}
        <div className="sr-only">
          <p>{modeLabels[mode]}</p>
          <h1 id="score-title">Résultat</h1>
        </div>
      </header>

      <p className="sr-only" aria-live="polite">
        {timeUpAnnouncement}
      </p>

      {timedOut ? (
        <p className="exam-timeout-notice">
          <Clock size={18} aria-hidden="true" />{" "}
          {isMockExam
            ? "Temps écoulé : l’examen s’est arrêté à la fin du chrono."
            : "Temps écoulé : la série s’est arrêtée à la fin du chrono."}
        </p>
      ) : null}

      {celebrate && attempts.length > 0 && !encouragement ? (
        <Confetti variant={percent >= 80 || listMastered ? "big" : "normal"} />
      ) : null}

      {mockScore !== null ? (
        <div className="score-hero score-hero-mock">
          <div
            className="score-ring score-ring-mock"
            aria-label={`Score estimé : ${mockScore} sur ${MOCK_SCORE_MAX}`}
          >
            <span>{mockScore}</span>
            <small>/{MOCK_SCORE_MAX}</small>
          </div>
          <div>
            {resultWords}
            <h2 className="score-estimate">
              Score estimé : {mockScore} / {MOCK_SCORE_MAX}
            </h2>
            <p className="score-estimate-detail">{correctSummary}</p>
            {unanswered ? (
              <p className="score-unanswered">{unansweredLabel}</p>
            ) : null}
            <p className="score-estimate-note">
              Estimation indicative : ce n&rsquo;est pas le barème officiel du
              NITE. Cette note n&rsquo;est pas enregistrée.
            </p>
          </div>
        </div>
      ) : (
        <div className="score-hero">
          <div className="score-ring" aria-label={`${percent} pour cent de bonnes réponses`}>
            <span>{percent}</span>
            <small>%</small>
          </div>
          <div>
            {resultWords}
            <h2>{correctSummary}</h2>
            <p>
              {mistakes.length
                ? `${mistakes.length} ${mistakes.length <= 1 ? "mot à revoir" : "mots à revoir"}`
                : unanswered
                  ? attempts.length
                    ? "Aucune erreur"
                    : "Aucune réponse donnée"
                  : "Tout est juste"}
            </p>
            {unanswered ? (
              <p className="score-unanswered">{unansweredLabel}</p>
            ) : null}
            {newlyMastered > 0 ? (
              <p className="score-gained">
                +{newlyMastered} {newlyMastered <= 1 ? "mot acquis" : "mots acquis"}
              </p>
            ) : null}
          </div>
        </div>
      )}

      <div className="score-actions">
        <Button icon={<RotateCcw size={18} />} variant="secondary" onClick={onRepeat}>
          Recommencer
        </Button>
        {/* The ✕ above does the same, but a labelled way out is easier to find
            at the end of a run. */}
        <Button icon={<ArrowLeft size={18} />} variant="ghost" onClick={onBack}>
          {isMockExam ? "Retour aux listes" : "Retour à la liste"}
        </Button>
      </div>

      {/* Progress is the SRS's word: a mock exam records none, so there is
          none to report. */}
      {isMockExam ? null : (
        <section className="progress-insights" aria-labelledby="progress-insights-heading">
          <h2 id="progress-insights-heading">Point de progression</h2>
          <div className="insight-grid">
            <article className="insight-card">
              <strong>{progressInsights.frequentErrors.length}</strong>
              <span>Erreurs fréquentes</span>
              <p>
                {progressInsights.frequentErrors.length
                  ? progressInsights.frequentErrors
                      .map((item) => item.word)
                      .join(", ")
                  : "Aucune erreur répétée détectée."}
              </p>
            </article>
            <article className="insight-card">
              <strong>{progressInsights.learningWords.length}</strong>
              <span>Encore en cours</span>
              <p>
                {progressInsights.learningWords.length
                  ? progressInsights.learningWords
                      .map((item) => item.word)
                      .join(", ")
                  : "Aucun mot en cours d\u2019apprentissage dans ce résultat."}
              </p>
            </article>
            <article className="insight-card">
              <strong>{progressInsights.masteredWords.length}</strong>
              <span>Acquis maintenant</span>
              <p>
                {progressInsights.masteredWords.length
                  ? progressInsights.masteredWords
                      .map((item) => item.word)
                      .join(", ")
                  : "Aucun nouveau mot acquis pour l\u2019instant."}
              </p>
            </article>
          </div>
        </section>
      )}

      <div className="result-grid">
        <section className="result-panel" aria-labelledby="correct-heading">
          <h2 id="correct-heading">
            <CheckCircle2 size={18} /> Bonnes réponses
          </h2>
          {correct.length ? (
            <ul className="result-list">
              {correct.map((attempt) => (
                <li key={`${attempt.itemId}-${attempt.prompt}-correct`}>
                  <strong dir="auto">{attempt.prompt}</strong>
                  <span dir="auto">{attempt.correctAnswer}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Aucune bonne réponse pour l&rsquo;instant.</p>
          )}
        </section>

        <section className="result-panel" aria-labelledby="mistakes-heading">
          <h2 id="mistakes-heading">
            <XCircle size={18} /> Erreurs
          </h2>
          {mistakes.length ? (
            <ul className="result-list">
              {mistakes.map((attempt) => (
                <li key={`${attempt.itemId}-${attempt.prompt}-wrong`}>
                  <strong dir="auto">{attempt.prompt}</strong>
                  <span dir="auto">
                    {answerLabel(attempt)} / {attempt.correctAnswer}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Aucune erreur.</p>
          )}
        </section>
      </div>

      <section className="test-review-panel" aria-labelledby="test-review-heading">
        <h2 id="test-review-heading">
          <ListChecks size={18} /> Détail des réponses
        </h2>
        <ol className="attempt-list">
          {attempts.map((attempt, index) => (
            <li
              className={`attempt-card ${attempt.isCorrect ? "correct" : "wrong"}`}
              key={`${attempt.itemId}-${attempt.prompt}-${index}`}
            >
              <div className="attempt-top">
                <div>
                  <small>{questionTypeLabels[attempt.questionType]}</small>
                  <strong dir="auto">{attempt.prompt}</strong>
                </div>
                <span
                  className={`attempt-result ${attempt.isCorrect ? "correct" : "wrong"}`}
                >
                  {attempt.isCorrect ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                  {attempt.isCorrect ? "Correct" : "Erreur"}
                </span>
              </div>
              <dl className="attempt-answers">
                <div>
                  <dt>Ta réponse</dt>
                  <dd dir="auto">{answerLabel(attempt)}</dd>
                </div>
                <div>
                  <dt>Bonne réponse</dt>
                  <dd dir="auto">{attempt.correctAnswer}</dd>
                </div>
              </dl>
              {!attempt.isCorrect ? (
                <p className="correction">
                  Correction : <strong>{attempt.prompt}</strong> = {attempt.correctAnswer}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      <section className="review-panel" aria-labelledby="review-heading">
        <h2 id="review-heading">Mots à revoir</h2>
        {reviewWords.length ? (
          <div className="review-chips">
            {reviewWords.map((item) => (
              <span key={item.id}>
                {item.word} / {item.translation}
              </span>
            ))}
          </div>
        ) : (
          <p className="muted">Aucun mot à revoir.</p>
        )}
      </section>
    </section>
  );
}

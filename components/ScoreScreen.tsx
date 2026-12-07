"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  ListChecks,
  RotateCcw,
  XCircle
} from "lucide-react";
import { Mascot } from "@/components/Mascot";
import { Button } from "@/components/ui";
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
  /** A mock exam stopped with « Arrêter l’examen » (not when reviewing history). */
  stopped?: boolean;
  /** Replaces the mode label above « Résultat » (a mock exam's title). */
  eyebrow?: string;
}

// Labels only: the keys are persisted QuizMode / QuizQuestionType values.
const modeLabels: Record<QuizMode, string> = {
  written: "Quiz écrit",
  choice: "Choix multiple",
  mixed: "Test mixte",
  test: "Me tester",
  "full-review": "Révision complète",
  exam: "Chrono examen"
};

const questionTypeLabels = {
  written: "Écrit",
  choice: "Choix multiple"
};

export function ScoreScreen({
  attempts,
  list,
  mode,
  onBack,
  onRepeat,
  unanswered = 0,
  timedOut = false,
  stopped = false,
  eyebrow
}: ScoreScreenProps) {
  const correct = attempts.filter((attempt) => attempt.isCorrect);
  const mistakes = attempts.filter((attempt) => !attempt.isCorrect);
  // In an exam series an unanswered question is a lost point, as on the day.
  const questionTotal = attempts.length + unanswered;
  const percent = questionTotal
    ? Math.round((correct.length / questionTotal) * 100)
    : 0;
  const unansweredLabel = `${unanswered} ${
    unanswered <= 1 ? "question non répondue" : "questions non répondues"
  }`;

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
          `Temps écoulé. ${correct.length} sur ${questionTotal}, ${unansweredLabel}.`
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
        <Button variant="ghost" size="sm" icon={<ArrowLeft size={17} />} onClick={onBack}>
          Retour
        </Button>
        <div>
          <p className="eyebrow">{eyebrow ?? modeLabels[mode]}</p>
          <h1 id="score-title">Résultat</h1>
        </div>
        <span className="study-count">{percent}%</span>
      </header>

      <p className="sr-only" aria-live="polite">
        {timeUpAnnouncement}
      </p>

      {timedOut ? (
        <p className="exam-timeout-notice">
          <Clock size={18} aria-hidden="true" /> Temps écoulé : la série
          s&rsquo;est arrêtée à la fin du chrono.
        </p>
      ) : null}

      {stopped ? (
        <p className="exam-timeout-notice">
          <Clock size={18} aria-hidden="true" /> Examen arrêté : les questions
          restantes comptent comme non répondues.
        </p>
      ) : null}

      <div className="score-hero">
        <div
          className="score-ring"
          aria-label={`${percent} pour cent de bonnes réponses`}
          style={{ ["--ring" as string]: `${percent * 3.6}deg` }}
        >
          <span>{percent}</span>
          <small>%</small>
        </div>
        <div className="score-hero-copy">
          <p className="score-cheer">
            <Mascot
              size={36}
              mood={percent >= 80 ? "happy" : percent >= 50 ? "neutral" : "oops"}
            />
            {percent >= 80
              ? "Excellent travail !"
              : percent >= 50
                ? "Bien joué, on continue."
                : "Ça viendra : vos erreurs reviendront bientôt."}
          </p>
          <h2>
            {correct.length} bonne{correct.length > 1 ? "s" : ""} réponse
            {correct.length > 1 ? "s" : ""} sur {questionTotal}
          </h2>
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
        </div>
      </div>

      <div className="score-actions">
        <Button icon={<RotateCcw size={18} />} variant="secondary" onClick={onRepeat}>
          Recommencer
        </Button>
      </div>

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

      <div className="result-grid">
        <section className="result-panel" aria-labelledby="correct-heading">
          <h2 id="correct-heading">
            <CheckCircle2 size={18} /> Bonnes réponses
          </h2>
          {correct.length ? (
            <ul className="result-list">
              {correct.map((attempt) => (
                <li key={`${attempt.itemId}-${attempt.prompt}-correct`}>
                  <strong>{attempt.prompt}</strong>
                  <span>{attempt.correctAnswer}</span>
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
                  <strong>{attempt.prompt}</strong>
                  <span>
                    {attempt.userAnswer || "Pas de réponse"} / {attempt.correctAnswer}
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
                  <strong>{attempt.prompt}</strong>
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
                  <dt>Votre réponse</dt>
                  <dd>{attempt.userAnswer || "Pas de réponse"}</dd>
                </div>
                <div>
                  <dt>Bonne réponse</dt>
                  <dd>{attempt.correctAnswer}</dd>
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

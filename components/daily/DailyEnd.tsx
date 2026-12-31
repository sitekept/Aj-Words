import type { ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { Confetti } from "@/components/Confetti";
import { Mascot } from "@/components/Mascot";
import { RichText } from "@/components/RichText";
import { Button, IconButton } from "@/components/ui";
import { isClozeText } from "@/lib/cloze";
import type { DailyEndData } from "@/lib/daily-view";
import { useMessages } from "@/lib/i18n/context";
import { isLowScore } from "@/lib/motivation";
import { hasAuthoredOptions } from "@/lib/quiz-options";
import { useCardDir } from "@/lib/useCardDir";
import type { QuizAttempt, VocabularyItem, WordList } from "@/types/vocabulary";
import styles from "./daily.module.css";

interface DailyEndProps {
  end: DailyEndData;
  /** The run's answers, for the score line. */
  attempts: readonly QuizAttempt[];
  /** Where the card of `end.fact` is read. */
  lists: readonly WordList[];
  onMore: () => void;
  /** « Terminer » and ✕: back to the library. */
  onBack: () => void;
  /** The reminder's offer (another feature); nothing is reserved for it. */
  children?: ReactNode;
}

/** What names a card: the question of a hand-written one, else its word. */
const cardName = (item: VocabularyItem): string =>
  hasAuthoredOptions(item) && !isClozeText(item.translation) ? item.translation : item.word;

/** The end of a session of the day, in place of the score screen. */
export function DailyEnd({ end, attempts, lists, onMore, onBack, children }: DailyEndProps) {
  const messages = useMessages();
  const t = messages.daily;
  const dirOf = useCardDir();
  const { fact, tomorrow } = end;
  const recovered =
    fact.kind === "recovered"
      ? lists
          .find((list) => list.id === fact.listId)
          ?.items.find((item) => item.id === fact.cardId)
      : undefined;
  const correct = attempts.filter((attempt) => attempt.isCorrect).length;
  const percent = attempts.length ? Math.round((correct / attempts.length) * 100) : 0;

  return (
    <section className="study-view" aria-labelledby="daily-end-title">
      <header className="study-header">
        <IconButton className="study-exit" label={t.end.quit} onClick={onBack}>
          <X size={20} aria-hidden="true" />
        </IconButton>
      </header>
      {attempts.length && !isLowScore(percent) ? (
        <Confetti variant={percent >= 80 ? "big" : "normal"} />
      ) : null}

      <div className={styles.end}>
        <Mascot size={88} mood="happy" />
        <div className={styles.endHeading}>
          <p className="eyebrow">{t.end.eyebrow}</p>
          <h1 id="daily-end-title">{t.done.title}</h1>
          {attempts.length ? (
            <p className={styles.quiet}>
              {messages.score.correctSummary(correct, attempts.length)}
            </p>
          ) : null}
        </div>

        <div className={styles.fact}>
          <p>
            {fact.kind === "recovered"
              ? t.end.recovered
              : fact.kind === "discovered"
                ? t.end.discovered(fact.count)
                : t.end.reviewed(fact.count)}
          </p>
          {recovered ? (
            <p className={styles.factCard} dir={dirOf(cardName(recovered))}>
              <RichText text={cardName(recovered)} />
            </p>
          ) : null}
        </div>

        {tomorrow ? (
          <p className={styles.tomorrow}>
            {tomorrow === "exam"
              ? t.end.examTomorrow
              : (tomorrow.first ? t.end.tomorrowFirst : t.end.tomorrow)(tomorrow.toReview, tomorrow.newCards, tomorrow.minutes)}
          </p>
        ) : null}

        {children}

        <div className={styles.endActions}>
          <Button size="lg" onClick={onBack}>
            {t.end.finish}
          </Button>
          {end.more ? (
            <Button
              variant="outline"
              icon={<Plus size={18} aria-hidden="true" />}
              onClick={onMore}
            >
              {t.more(end.more)}
            </Button>
          ) : null}
          {end.more && end.planWantsMore ? (
            <p className={styles.quiet}>{t.done.plan}</p>
          ) : null}
        </div>
      </div>
    </section>
  );
}

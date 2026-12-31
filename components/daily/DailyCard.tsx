import { ArrowRight, Check, Plus } from "lucide-react";
import { Mascot } from "@/components/Mascot";
import { Button, cx } from "@/components/ui";
import type { DailyView } from "@/lib/daily-view";
import { useMessages } from "@/lib/i18n/context";
import { subjectLabel, type SubjectId } from "@/lib/study-subject";
import { useCardDir } from "@/lib/useCardDir";
import styles from "./daily.module.css";

interface DailyCardProps {
  view: DailyView;
  /** `subject`: the answer to « Quelle matière ? ». */
  onStart: (subject?: SubjectId) => void;
  onMore: () => void;
}

const TITLE_ID = "daily-title";

/**
 * « Ta séance du jour », at the top of the library: one subject, one size, one
 * button. It never shows a pending total nor a count of series done, and once
 * a series is finished the day is done, whatever the plan still holds.
 */
export function DailyCard({ view, onStart, onMore }: DailyCardProps) {
  const messages = useMessages();
  const t = messages.daily;
  const dirOf = useCardDir();
  const done = view.status === "done" || (view.status === "resume" && view.extra);

  return (
    <section
      className={cx(styles.card, done && styles.cardDone)}
      aria-labelledby={TITLE_ID}
    >
      <Mascot size={56} mood={done ? "happy" : "neutral"} />
      <div className={styles.copy}>
        <h3 id={TITLE_ID} className={styles.title}>
          {done ? t.done.title : t.title}
        </h3>
        {view.status === "ask" ? <p>{t.ask}</p> : null}
        {view.status === "empty" ? <p>{t.empty}</p> : null}
        {view.status === "ready" || view.status === "resume" ? (
          <>
            <p className={styles.subject}>
              <bdi dir={dirOf(subjectLabel(view.subject, messages))}>
                {subjectLabel(view.subject, messages)}
              </bdi>
            </p>
            <p>
              {view.status === "resume"
                ? t.left(view.cards, view.minutes)
                : t.size(view.cards, view.minutes)}
            </p>
            {view.series > 1 ? <p className={styles.quiet}>{t.series(view.series)}</p> : null}
          </>
        ) : null}
        {view.status === "done" ? (
          <p>{!view.more ? t.done.rest : view.planWantsMore ? t.done.plan : t.done.text}</p>
        ) : null}
      </div>

      {view.status === "ask" ? (
        <div className={styles.subjects}>
          {view.subjects.map((subject) => {
            const label = subjectLabel(subject, messages);
            return (
              <Button
                key={subject.id}
                variant="secondary"
                className={styles.subjectButton}
                onClick={() => onStart(subject.id)}
              >
                <bdi dir={dirOf(label)}>{label}</bdi>
              </Button>
            );
          })}
        </div>
      ) : null}

      {view.status === "ready" || view.status === "resume" ? (
        <Button
          className={styles.action}
          size="lg"
          variant={view.extra ? "secondary" : "primary"}
          icon={<ArrowRight size={18} className="icon-mirror" aria-hidden="true" />}
          onClick={() => onStart()}
        >
          {view.status === "resume" ? t.resume : t.start}
        </Button>
      ) : null}

      {view.status === "done" && view.more ? (
        <Button
          className={styles.action}
          variant="outline"
          icon={<Plus size={18} aria-hidden="true" />}
          onClick={onMore}
        >
          {t.more(view.more)}
        </Button>
      ) : null}
      {done ? <Check className={styles.doneMark} size={22} aria-hidden="true" /> : null}
    </section>
  );
}

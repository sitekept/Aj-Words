import { CalendarDays, ChevronDown, Pencil, Timer } from "lucide-react";
import { Button, cx } from "@/components/ui";
import type { PreviewDay } from "@/lib/daily-view";
import { startOfDay, type LocalDay, type PlanSettings, type StudyPlan } from "@/lib/exam-plan";
import { uiLocale } from "@/lib/formatting";
import { useLocale, useMessages } from "@/lib/i18n/context";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/locale";
import { subjectLabel, type StudySubject } from "@/lib/study-subject";
import { useCardDir } from "@/lib/useCardDir";
import styles from "./plan.module.css";

interface PlanCardProps {
  settings: PlanSettings | null;
  /** Null without a plan, or when none of its lists is shown here. */
  plan: StudyPlan | null;
  ahead: readonly PreviewDay[];
  /** The plan's subject, null when hidden here. */
  subject: StudySubject | null;
  /** One series was finished today: the day asks nothing more. */
  dayDone: boolean;
  /** Opens the form (create or edit). */
  onSetup: () => void;
  /** Opens the form for another exam. */
  onAnother: () => void;
  /** « Continuer sans date ». */
  onGoOn: () => void;
  onStartMock: (id: string) => void;
}

const TITLE_ID = "plan-title";

const formatDay = (day: LocalDay, locale: Locale, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(uiLocale(locale), options).format(startOfDay(day));

const planTitle = (
  plan: StudyPlan,
  date: LocalDay | null,
  messages: Messages,
  locale: Locale
): string => {
  const t = messages.plan;
  switch (plan.phase) {
    case "past":
      return t.past.title;
    case "today":
      return t.examDay;
    case "eve":
      return t.eve;
    case "running":
      return plan.countdown !== null
        ? t.countdown(plan.countdown)
        : t.on(formatDay(date ?? "", locale, { day: "numeric", month: "long" }));
    case "undated":
      return t.undated;
  }
};

/** What today holds; null once the day is done, or with nothing to say. */
const todayText = (plan: StudyPlan, dayDone: boolean, messages: Messages): string | null => {
  const t = messages.plan.today;
  if (dayDone) {
    return null;
  }
  const newCards = plan.days[0]?.newCards ?? 0;
  if (newCards) {
    return t.newCards(newCards);
  }
  return plan.phase === "running"
    ? t.review
    : plan.phase === "eve"
      ? t.eve
      : plan.phase === "today"
        ? t.examDay
        : null;
};

/** The exam plan, under the session of the day. */
export function PlanCard({
  settings,
  plan,
  ahead,
  subject,
  dayDone,
  onSetup,
  onAnother,
  onGoOn,
  onStartMock
}: PlanCardProps) {
  const messages = useMessages();
  const t = messages.plan;
  const locale = useLocale();
  const dirOf = useCardDir();

  if (!settings) {
    return (
      <section className={cx(styles.card, styles.invite)} aria-labelledby={TITLE_ID}>
        <div className={styles.copy}>
          <h3 id={TITLE_ID} className={styles.title}>
            {t.invite.title}
          </h3>
          <p>{t.invite.text}</p>
        </div>
        <Button
          variant="outline"
          icon={<CalendarDays size={18} aria-hidden="true" />}
          onClick={onSetup}
        >
          {t.invite.create}
        </Button>
      </section>
    );
  }

  const editButton = (
    <Button
      variant="ghost"
      size="sm"
      icon={<Pencil size={16} aria-hidden="true" />}
      onClick={onSetup}
    >
      {t.edit}
    </Button>
  );

  if (!plan || !subject) {
    return (
      <section className={styles.card}>
        <div className={styles.copy}>
          <p>{t.hidden}</p>
        </div>
        <div className={styles.actions}>{editButton}</div>
      </section>
    );
  }

  const label = subjectLabel(subject, messages);
  const today = todayText(plan, dayDone, messages);
  const mock = plan.days[0]?.mock ?? null;
  const past = plan.phase === "past";
  // The eve has a single day left: today's line already says it all.
  const reduced = plan.reduced && plan.phase === "running";

  return (
    <section className={styles.card} aria-labelledby={TITLE_ID}>
      <div className={styles.head}>
        <div className={styles.copy}>
          <h3 id={TITLE_ID} className={styles.title}>
            {planTitle(plan, settings.date, messages, locale)}
          </h3>
          <p className={styles.subject}>
            <bdi dir={dirOf(label)}>{label}</bdi>
          </p>
        </div>
        {past || plan.phase === "undated" ? null : editButton}
      </div>

      {today || mock || past || reduced ? (
        <div className={styles.copy}>
          {today ? <p className={styles.today}>{today}</p> : null}
          {mock ? <p>{mock.done ? t.today.mockDone : t.today.mock}</p> : null}
          {reduced ? <p>{t.reduced(plan.planned)}</p> : null}
          {past ? <p>{t.past.text}</p> : null}
        </div>
      ) : null}

      {mock && !mock.done ? (
        <Button
          variant="outline"
          icon={<Timer size={18} aria-hidden="true" />}
          onClick={() => onStartMock(mock.id)}
        >
          {t.today.startMock}
        </Button>
      ) : null}

      {past ? (
        <div className={styles.choices}>
          <Button variant="secondary" onClick={onAnother}>
            {t.past.another}
          </Button>
          <Button variant="outline" onClick={onGoOn}>
            {t.past.goOn}
          </Button>
        </div>
      ) : null}

      {plan.phase === "undated" ? (
        <Button
          variant="outline"
          icon={<CalendarDays size={18} aria-hidden="true" />}
          onClick={onSetup}
        >
          {t.addDate}
        </Button>
      ) : null}

      {ahead.length ? (
        <details className={styles.ahead}>
          <summary>
            <span>{t.ahead.title}</span>
            <ChevronDown size={20} className={styles.chevron} aria-hidden="true" />
          </summary>
          <ol>
            {ahead.map((day) => (
              <li key={day.date} className={day.kind === "study" ? undefined : styles.marked}>
                <span className={styles.day}>
                  {formatDay(day.date, locale, { weekday: "short", day: "numeric", month: "short" })}
                </span>
                <span>
                  {day.kind === "exam"
                    ? t.ahead.exam
                    : day.newCards
                      ? t.ahead.newCards(day.newCards)
                      : t.ahead.review}
                </span>
                {day.kind === "mock" ? (
                  <span className={styles.badge}>{t.ahead.mock}</span>
                ) : null}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </section>
  );
}

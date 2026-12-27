import { CheckCircle2, Eye, History } from "lucide-react";
import { RichText } from "@/components/RichText";
import { Button } from "@/components/ui";
import { uiLocale } from "@/lib/formatting";
import { useLocale, useMessages } from "@/lib/i18n/context";
import { useCardDir } from "@/lib/useCardDir";
import type { Locale } from "@/lib/locale";
import { dueByDay, hardestWords, sessionSuccessSeries } from "@/lib/stats";
import type { TestHistoryEntry, VocabularyItem } from "@/types/vocabulary";

interface TestHistoryProps {
  entries: TestHistoryEntry[];
  items?: VocabularyItem[];
  /** A `termFirst` list: name a card by its question, not by its answer. */
  questionFirst?: boolean;
  onReview: (entry: TestHistoryEntry) => void;
}

const formatDate = (value: string, locale: Locale) =>
  new Intl.DateTimeFormat(uiLocale(locale), {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));

export function TestHistory({ entries, items, questionFirst, onReview }: TestHistoryProps) {
  const messages = useMessages();
  const t = messages.history;
  const locale = useLocale();
  const dirOf = useCardDir();
  const latestEntries = entries.slice(0, 8);

  // Compact stats over the full history/list (charts are pure CSS; the data
  // helpers live in lib/stats.ts). Each block only renders when it has data.
  const sessions = sessionSuccessSeries(entries);
  const hardest = items ? hardestWords(items) : [];
  const dueBuckets = items ? dueByDay(
        // « À revoir » is about cards already studied (lib/srs.ts `isToReview`).
        items.filter((item) => item.attempts > 0),
        new Date().toISOString(),
        7,
        messages
      ) : [];
  const dueTotal = dueBuckets.reduce((sum, bucket) => sum + bucket.count, 0);
  const maxDue = Math.max(...dueBuckets.map((bucket) => bucket.count), 1);
  const hasStats = sessions.length > 0 || hardest.length > 0 || dueTotal > 0;

  const latestScore = sessions.length ? sessions[sessions.length - 1].score : 0;
  const dueDays = dueBuckets.filter((bucket) => bucket.count > 0);

  return (
    <section className="test-history-section" aria-labelledby="test-history-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">{t.eyebrow}</p>
          <h2 id="test-history-heading">
            <History size={20} /> {t.title}
          </h2>
        </div>
      </div>

      {hasStats ? (
        <div className="stats-panel">
          {sessions.length ? (
            <div className="stats-block">
              <h3>{t.progressTitle}</h3>
              <div
                className="stats-chart-scroll"
                role="img"
                aria-label={t.sessionsChart(sessions.length, latestScore)}
              >
                <div
                  className="stats-bars"
                  data-scrollable={sessions.length > 15 || undefined}
                  aria-hidden="true"
                >
                  {sessions.map((point) => (
                    <span
                      key={point.id}
                      className="stats-bar"
                      style={{ height: `${Math.max(point.score, 4)}%` }}
                      title={t.sessionBarTitle(point.score, formatDate(point.createdAt, locale))}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {hardest.length ? (
            <div className="stats-block">
              <h3>{t.hardestTitle}</h3>
              <ul className="stats-chip-list" aria-label={t.hardestList}>
                {hardest.map(({ item, wrongCount }) => (
                  <li className="stats-chip" key={item.id}>
                    <span dir={dirOf(questionFirst ? item.translation : item.word)}>
                      <RichText text={questionFirst ? item.translation : item.word} />
                    </span>
                    <span
                      className="stats-chip-count"
                      aria-label={t.missed(wrongCount)}
                    >
                      ✗{wrongCount}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {dueTotal > 0 ? (
            <div className="stats-block">
              <h3>{t.dueTitle}</h3>
              <div
                className="stats-due"
                role="img"
                aria-label={t.dueChart(dueTotal, dueDays)}
              >
                <div className="stats-due-bars" aria-hidden="true">
                  {dueBuckets.map((bucket) => (
                    <div
                      className="stats-due-col"
                      key={bucket.date}
                      title={t.dueDayTitle(bucket.count, bucket.label)}
                    >
                      <strong>{bucket.count}</strong>
                      <span className="stats-due-meter">
                        <span
                          className="stats-due-bar"
                          style={{
                            height: bucket.count
                              ? `${Math.max((bucket.count / maxDue) * 100, 8)}%`
                              : "0%"
                          }}
                        />
                      </span>
                      <small>{bucket.label}</small>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {latestEntries.length ? (
        <div className="history-list">
          {latestEntries.map((entry) => (
            <article className="history-row" key={entry.id}>
              <div className="history-score" aria-label={t.scoreAria(entry.score)}>
                <strong>{entry.score}</strong>
                <span>%</span>
              </div>
              <div className="history-meta">
                <strong>{t.modes[entry.mode]}</strong>
                <span>
                  <CheckCircle2 size={14} />
                  {t.correctOf(entry.correctCount, entry.total)}
                </span>
                <small>{formatDate(entry.createdAt, locale)}</small>
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon={<Eye size={16} />}
                onClick={() => onReview(entry)}
              >
                {t.review}
              </Button>
            </article>
          ))}
        </div>
      ) : (
        <div className="history-empty">
          <p className="muted">{t.empty}</p>
        </div>
      )}
    </section>
  );
}

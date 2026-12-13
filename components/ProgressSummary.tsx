import { CheckCircle2, Circle, Clock3 } from "lucide-react";
import { useMessages } from "@/lib/i18n/context";
import { getProgress } from "@/lib/vocabulary-storage";
import type { VocabularyItem } from "@/types/vocabulary";

interface ProgressSummaryProps {
  items: VocabularyItem[];
  compact?: boolean;
}

export function ProgressSummary({ items, compact }: ProgressSummaryProps) {
  const t = useMessages().progress.summary;
  const progress = getProgress(items);
  const masteredWidth = progress.total
    ? `${(progress.mastered / progress.total) * 100}%`
    : "0%";
  const learningWidth = progress.total
    ? `${(progress.learning / progress.total) * 100}%`
    : "0%";
  const freshWidth = progress.total
    ? `${(progress.fresh / progress.total) * 100}%`
    : "0%";

  return (
    <div className={compact ? "progress compact" : "progress"}>
      <div className="progress-track" aria-hidden="true">
        <span className="progress-mastered" style={{ width: masteredWidth }} />
        <span className="progress-learning" style={{ width: learningWidth }} />
        <span className="progress-new" style={{ width: freshWidth }} />
      </div>
      <dl className="progress-stats" aria-label={t.label}>
        <div>
          <dt>
            <CheckCircle2 size={14} /> {t.mastered}
          </dt>
          <dd>{progress.mastered}</dd>
        </div>
        <div>
          <dt>
            <Clock3 size={14} /> {t.learning}
          </dt>
          <dd>{progress.learning}</dd>
        </div>
        <div>
          <dt>
            <Circle size={14} /> {t.fresh}
          </dt>
          <dd>{progress.fresh}</dd>
        </div>
      </dl>
    </div>
  );
}

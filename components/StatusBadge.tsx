import { useMessages } from "@/lib/i18n/context";
import type { LearningStatus } from "@/types/vocabulary";

// The labels come from the dictionary (`progress.status`); the keys are
// persisted `status` data and also feed the `status-${status}` CSS class, so
// they stay in English.
export function StatusBadge({ status }: { status: LearningStatus }) {
  const labels = useMessages().progress.status;
  return <span className={`status-badge status-${status}`}>{labels[status]}</span>;
}

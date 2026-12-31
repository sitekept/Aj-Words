"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { DailyCard } from "@/components/daily/DailyCard";
import { PlanCard } from "@/components/plan/PlanCard";
import type { PlanSettings } from "@/lib/exam-plan";
import type { SubjectId } from "@/lib/study-subject";
import type { Daily } from "@/lib/useDaily";
import styles from "./daily.module.css";

// The form is opened once in a while: it stays out of the first load.
const PlanSetup = dynamic(() =>
  import("@/components/plan/PlanSetup").then((module) => module.PlanSetup)
);

interface DailyHomeProps {
  daily: Daily;
  /** Starts or resumes the session and shows it. */
  onStart: (subject?: SubjectId) => void;
  onMore: () => void;
  /** Opens the rules of a practice exam (`setMockToConfirm`). */
  onStartMock: (id: string) => void;
  /** A plan was made or changed, not removed (for the statistics). */
  onPlanCreated?: (settings: PlanSettings) => void;
}

/** The top of the library: the session of the day, then the exam plan. */
export function DailyHome({
  daily,
  onStart,
  onMore,
  onStartMock,
  onPlanCreated
}: DailyHomeProps) {
  // « another »: the same form, for a new exam after the last one.
  const [setup, setSetup] = useState<"edit" | "another" | null>(null);
  const { view, settings, subjects } = daily;

  if (!view) {
    return null;
  }

  return (
    <div className={styles.home}>
      <DailyCard view={view} onStart={onStart} onMore={onMore} />
      <PlanCard
        settings={settings}
        plan={daily.plan}
        ahead={daily.ahead}
        subject={subjects.find(({ id }) => id === settings?.subject) ?? null}
        dayDone={view.status === "done" || (view.status === "resume" && view.extra)}
        onSetup={() => setSetup("edit")}
        onAnother={() => setSetup("another")}
        onGoOn={() => {
          if (settings) {
            // Without a date, `since` has no meaning.
            daily.savePlan({
              subject: settings.subject,
              date: null,
              minutes: settings.minutes,
              excluded: settings.excluded
            });
          }
        }}
        onStartMock={onStartMock}
      />
      {setup ? (
        <PlanSetup
          today={daily.today}
          subjects={subjects}
          studied={daily.subject}
          previous={settings}
          another={setup === "another"}
          onSave={(next) => {
            const saved = daily.savePlan(next);
            if (next) {
              onPlanCreated?.(next);
            }
            return saved;
          }}
          onClose={() => setSetup(null)}
        />
      ) : null}
    </div>
  );
}

import { ArrowRight, Check } from "lucide-react";
import { InstallAppGuide } from "@/components/InstallAppGuide";
import { Button, cx } from "@/components/ui";
import { EXAM_IDS, type ExamId } from "@/lib/exams";
import { LIST_SECTION_INFO, groupListsBySection } from "@/lib/list-sections";

// Presentation of each exam on the welcome screen. Typed by ExamId, so adding
// an exam to lib/exams.ts fails the build until it has a card here.
const EXAM_CHOICES: Record<
  ExamId,
  { name: string; language: string; description: string }
> = {
  amirnet: {
    name: "AMIRNET",
    language: "Anglais",
    description:
      "Le test d’anglais du NITE, qui fixe votre niveau d’anglais à l’université."
  },
  yael: {
    name: "YAEL",
    language: "Hébreu",
    description:
      "Le test d’hébreu du NITE, pour entrer à l’université quand l’hébreu n’est pas votre langue maternelle."
  }
};

/** Focus target when « Changer d'examen » opens the picker (VocabularyApp). */
export const EXAM_PICKER_HEADING_ID = "exam-picker-title";

interface ExamPickerProps {
  /** The remembered exam when the student came to change it, else null. */
  currentExam: ExamId | null;
  /** Lists the library would show, to describe what each exam holds. */
  lists: ReadonlyArray<{ exam?: unknown; section?: unknown }>;
  onChoose: (exam: ExamId) => void;
  /** Present only when changing exam: goes back without changing anything. */
  onCancel?: () => void;
}

/**
 * The first screen: « Bienvenue » and the choice of the exam to revise. Shown
 * full width, in place of both panels, so it reaches phones too — the desktop
 * welcome panel is display:none below 760px.
 */
export function ExamPicker({
  currentExam,
  lists,
  onChoose,
  onCancel
}: ExamPickerProps) {
  const changing = Boolean(onCancel);

  return (
    <section className="exam-picker" aria-labelledby={EXAM_PICKER_HEADING_ID}>
      <div className="exam-picker-intro">
        <p className="eyebrow">AJ Words</p>
        <h1 id={EXAM_PICKER_HEADING_ID} tabIndex={-1}>
          {changing ? "Changer d’examen" : "Bienvenue"}
        </h1>
        <p>
          {changing
            ? "Choisissez l’examen que vous préparez maintenant. Votre progression est conservée pour les deux."
            : "Révisez le vocabulaire et les exercices des examens du NITE, à votre rythme. Tout reste sur votre appareil."}
        </p>
        <InstallAppGuide />
      </div>

      <h2 className="exam-picker-question" id="exam-picker-question">
        Quel examen préparez-vous&nbsp;?
      </h2>
      <ul className="exam-choices" aria-labelledby="exam-picker-question">
        {EXAM_IDS.map((exam) => {
          const choice = EXAM_CHOICES[exam];
          const examLists = lists.filter((list) => list.exam === exam);
          const count = examLists.length;
          // What the exam holds today, in section order. Sections with no list
          // yet (restatement, for now) are simply not announced.
          const sections = groupListsBySection(examLists)
            .flatMap((group) =>
              group.section ? [LIST_SECTION_INFO[group.section].label] : []
            )
            .join(" · ");
          const isCurrent = exam === currentExam;
          const nameId = `exam-choice-${exam}-name`;
          const metaId = `exam-choice-${exam}-meta`;
          const descriptionId = `exam-choice-${exam}-description`;

          return (
            <li key={exam}>
              <button
                type="button"
                className={cx(
                  "exam-choice",
                  `exam-choice-${exam}`,
                  isCurrent && "exam-choice-current"
                )}
                // Name: exam, language, what it holds and « Choix actuel »;
                // the one-line description is announced as the description.
                aria-labelledby={`${nameId} ${metaId}`}
                aria-describedby={descriptionId}
                aria-current={isCurrent ? "true" : undefined}
                onClick={() => onChoose(exam)}
              >
                <span className="exam-choice-head">
                  <span className="exam-choice-name" id={nameId}>
                    <strong>{choice.name}</strong>{" "}
                    <span className="exam-choice-language">
                      {choice.language}
                    </span>
                  </span>
                  <ArrowRight
                    className="exam-choice-arrow"
                    size={20}
                    aria-hidden="true"
                  />
                </span>
                <span className="exam-choice-description" id={descriptionId}>
                  {choice.description}
                </span>
                <span className="exam-choice-meta" id={metaId}>
                  <span>
                    {count} {count <= 1 ? "liste" : "listes"}
                    {sections ? ` · ${sections}` : ""}
                  </span>
                  {isCurrent ? (
                    <span className="exam-choice-badge">
                      <Check size={14} aria-hidden="true" /> Choix actuel
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {changing ? (
        <div className="exam-picker-actions">
          <Button variant="ghost" onClick={onCancel}>
            Annuler
          </Button>
        </div>
      ) : (
        <p className="exam-picker-note">
          Vous pourrez changer d’examen à tout moment.
        </p>
      )}
    </section>
  );
}

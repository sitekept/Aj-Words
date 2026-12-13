import { ArrowRight, Check, Languages } from "lucide-react";
import { InstallAppGuide } from "@/components/InstallAppGuide";
import { Button, cx } from "@/components/ui";
import { listCourses } from "@/lib/courses";
import {
  PERSONAL_LIBRARY,
  libraryChoiceOf,
  type LibraryChoice
} from "@/lib/exam-choice";
import { EXAM_IDS } from "@/lib/exams";
import { useMessages } from "@/lib/i18n/context";
import { LIST_SECTION_INFO, groupListsBySection } from "@/lib/list-sections";

// Presentation of each choice on the welcome screen: the exams, then the
// lists that belong to no exam. Typed by LibraryChoice, so adding an exam to
// lib/exams.ts fails the build until it has a card here.
const EXAM_CHOICES: Record<
  LibraryChoice,
  { name: string; language: string; description: string }
> = {
  amirnet: {
    name: "AMIRNET",
    language: "Anglais",
    description:
      "Le test d’anglais du NITE, qui fixe ton niveau d’anglais à l’université."
  },
  yael: {
    name: "YAEL",
    language: "Hébreu",
    description:
      "Le test d’hébreu du NITE, pour entrer à l’université quand l’hébreu n’est pas ta langue maternelle."
  },
  [PERSONAL_LIBRARY]: {
    name: "Listes personnalisées",
    language: "Tes cours",
    description:
      "Tes cours, tes termes, tes formules : tout ce que tu veux apprendre en plus."
  }
};

const CHOICES: LibraryChoice[] = [...EXAM_IDS, PERSONAL_LIBRARY];

/** Focus target when « Changer d'examen » opens the picker (VocabularyApp). */
export const EXAM_PICKER_HEADING_ID = "exam-picker-title";

interface ExamPickerProps {
  /** The remembered choice when the student came to change it, else null. */
  currentExam: LibraryChoice | null;
  /** Lists the library would show, to describe what each choice holds. */
  lists: ReadonlyArray<{ exam?: unknown; section?: unknown; course?: unknown }>;
  onChoose: (choice: LibraryChoice) => void;
  /** Present only when changing exam: goes back without changing anything. */
  onCancel?: () => void;
  /** The « Langue » control: reopens the language screen. */
  onChangeLanguage?: () => void;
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
  onCancel,
  onChangeLanguage
}: ExamPickerProps) {
  const changing = Boolean(onCancel);
  const messages = useMessages();
  // A choice with no list to show has no card — the personal lists on a fresh
  // authoring install, an exam the language does not show (YAEL in Hebrew) —
  // rather than a door to an empty room. With none left, the screen says so.
  const choices = CHOICES.flatMap((exam) => {
    const examLists = lists.filter((list) => libraryChoiceOf(list) === exam);
    return examLists.length ? [{ exam, examLists }] : [];
  });

  return (
    <section className="exam-picker" aria-labelledby={EXAM_PICKER_HEADING_ID}>
      <div className="exam-picker-intro">
        <p className="eyebrow">Mila</p>
        <h1 id={EXAM_PICKER_HEADING_ID} tabIndex={-1}>
          {changing ? "Changer d’examen" : "Bienvenue"}
        </h1>
        <p>
          {changing
            ? "Choisis ce que tu révises maintenant. Ta progression est conservée partout."
            : "Révise le vocabulaire et les exercices des examens du NITE, à ton rythme. Tout reste sur ton appareil."}
        </p>
        <InstallAppGuide />
      </div>

      {choices.length ? (
        <>
          <h2 className="exam-picker-question" id="exam-picker-question">
            Que veux-tu réviser&nbsp;?
          </h2>
          <ul className="exam-choices" aria-labelledby="exam-picker-question">
            {choices.map(({ exam, examLists }) => {
              const choice = EXAM_CHOICES[exam];
              const count = examLists.length;
              // What the choice holds today: an exam's sections in order (sections
              // with no list yet are simply not announced), the courses of the
              // personal lists.
              const sections =
                exam === PERSONAL_LIBRARY
                  ? listCourses(examLists).join(" · ")
                  : groupListsBySection(examLists)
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
        </>
      ) : (
        <div className="exam-picker-empty">
          <h2 className="exam-picker-question">{messages.examPicker.empty.title}</h2>
          <p className="exam-picker-note">{messages.examPicker.empty.body}</p>
        </div>
      )}

      {changing ? (
        <div className="exam-picker-actions">
          <Button variant="ghost" onClick={onCancel}>
            Annuler
          </Button>
        </div>
      ) : choices.length ? (
        <p className="exam-picker-note">
          Tu pourras changer d’examen à tout moment.
        </p>
      ) : null}

      {onChangeLanguage ? (
        <div className="exam-picker-language">
          <Button
            variant="ghost"
            size="sm"
            icon={<Languages size={17} aria-hidden="true" />}
            onClick={onChangeLanguage}
          >
            {messages.app.languageControl}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

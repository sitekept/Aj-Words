import type { ReactNode } from "react";
import { ArrowRight, Check } from "lucide-react";
import { InstallAppGuide } from "@/components/InstallAppGuide";
import { LanguageButton } from "@/components/LanguageButton";
import { Button, cx } from "@/components/ui";
import { listCourses } from "@/lib/courses";
import {
  PERSONAL_LIBRARY,
  libraryChoiceOf,
  type LibraryChoice
} from "@/lib/exam-choice";
import { EXAM_IDS } from "@/lib/exams";
import { NEXT_ENABLED } from "@/lib/features";
import { useLocale, useMessages } from "@/lib/i18n/context";
import { groupListsBySection, listSectionInfo } from "@/lib/list-sections";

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
  /** The « Langue » control, at the top of the card (LanguageButton). */
  onChangeLanguage?: () => void;
  /** Signing in, between the welcome and the choices (AccountInvite). */
  invite?: ReactNode;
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
  onChangeLanguage,
  invite
}: ExamPickerProps) {
  const changing = Boolean(onCancel);
  const messages = useMessages();
  const locale = useLocale();
  // « Tout reste sur ton appareil » is no longer true once accounts exist.
  const intro = NEXT_ENABLED ? messages.welcome.introNext : messages.welcome.intro;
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
        <div className="exam-picker-head">
          <p className="eyebrow">{messages.welcome.brand}</p>
          {onChangeLanguage ? (
            <div className="exam-picker-language">
              <LanguageButton onClick={onChangeLanguage} />
            </div>
          ) : null}
        </div>
        <h1 id={EXAM_PICKER_HEADING_ID} tabIndex={-1}>
          {changing ? messages.welcome.changeTitle : messages.welcome.title}
        </h1>
        <p>
          {changing ? messages.welcome.changeIntro : intro}
        </p>
        <InstallAppGuide />
      </div>

      {invite}

      {choices.length ? (
        <>
          <h2 className="exam-picker-question" id="exam-picker-question">
            {messages.welcome.question}
          </h2>
          <ul className="exam-choices" aria-labelledby="exam-picker-question">
            {choices.map(({ exam, examLists }) => {
              const choice = messages.welcome.choices[exam];
              const count = examLists.length;
              // What the choice holds today: an exam's sections in order (sections
              // with no list yet are simply not announced), the courses of the
              // personal lists.
              const sections =
                exam === PERSONAL_LIBRARY
                  ? listCourses(examLists, locale).join(" · ")
                  : groupListsBySection(examLists)
                      .flatMap((group) =>
                        group.section ? [listSectionInfo(group.section, messages).label] : []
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
                        {messages.welcome.listCount(count, sections)}
                      </span>
                      {isCurrent ? (
                        <span className="exam-choice-badge">
                          <Check size={14} aria-hidden="true" /> {messages.welcome.current}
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
            {messages.welcome.cancel}
          </Button>
        </div>
      ) : choices.length ? (
        <p className="exam-picker-note">
          {messages.welcome.changeLater}
        </p>
      ) : null}

    </section>
  );
}

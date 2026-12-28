import { CheckCircle2, ListChecks, XCircle } from "lucide-react";
import { ExamContext } from "@/components/ExamContext";
import { RichText } from "@/components/RichText";
import { useMessages } from "@/lib/i18n/context";
import { useCardDir, useExplanationDir } from "@/lib/useCardDir";
import type { CourseExam } from "@/lib/course-exams";
import type { QuizAttempt } from "@/types/vocabulary";

/**
 * The correction of a course's exam, on its score screen: every question in
 * the paper's order (« Passer » may have moved it), with the data it shares,
 * the answer given, the right one, and how it is found.
 */
export function ExamCorrection({
  exam,
  attempts
}: {
  exam: CourseExam;
  attempts: QuizAttempt[];
}) {
  const messages = useMessages();
  const t = messages.score;
  const dirOf = useCardDir();
  const explanationDirOf = useExplanationDir();
  const byItem = new Map(attempts.map((attempt) => [attempt.itemId, attempt]));

  return (
    <section className="test-review-panel" aria-labelledby="exam-correction-heading">
      <h2 id="exam-correction-heading">
        <ListChecks size={18} /> {t.courseExam.title}
      </h2>
      <ol className="attempt-list">
        {exam.list.items.map((item, index) => {
          const attempt = byItem.get(item.id);
          const correct = Boolean(attempt?.isCorrect);
          const context = exam.contexts.get(item.id);
          // The data of a group is shown once, above its first question.
          const startsGroup =
            context && context !== exam.contexts.get(exam.list.items[index - 1]?.id);

          return (
            <li key={item.id} className="exam-correction-item">
              {startsGroup ? <ExamContext blocks={context} /> : null}
              <div className={`attempt-card ${correct ? "correct" : "wrong"}`}>
                <div className="attempt-top">
                  <div>
                    <small>{t.courseExam.question(index + 1)}</small>
                    <strong dir={dirOf(item.translation)}>
                      <RichText text={item.translation} />
                    </strong>
                  </div>
                  <span className={`attempt-result ${correct ? "correct" : "wrong"}`}>
                    {correct ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                    {correct
                      ? t.attemptCorrect
                      : attempt
                        ? t.attemptWrong
                        : t.courseExam.unanswered}
                  </span>
                </div>
                <dl className="attempt-answers">
                  {attempt && !correct ? (
                    <div>
                      <dt>{t.yourAnswer}</dt>
                      <dd dir={dirOf(attempt.userAnswer)}>
                        <RichText text={attempt.userAnswer} />
                      </dd>
                    </div>
                  ) : null}
                  <div>
                    <dt>{t.rightAnswer}</dt>
                    <dd dir={dirOf(item.word)}>
                      <RichText text={item.word} />
                    </dd>
                  </div>
                  {item.note ? (
                    <div className="exam-correction-note">
                      <dt>{t.courseExam.explanation}</dt>
                      <dd dir={explanationDirOf(item.note)}>
                        <RichText text={item.note} />
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

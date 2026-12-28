import { RichText } from "@/components/RichText";
import { useMessages } from "@/lib/i18n/context";
import { useCardDir } from "@/lib/useCardDir";
import type { ExamBlock } from "@/lib/course-exams";

/** The data several questions of a course's exam share: text and tables. */
export function ExamContext({
  blocks,
  earlier = []
}: {
  blocks: ExamBlock[];
  /** The questions that came before this one, when « Passer » took it out of
      the paper's order: « Avec cette taxe… » relies on them. */
  earlier?: string[];
}) {
  const messages = useMessages();
  const dirOf = useCardDir();

  return (
    <section className="exam-context" aria-label={messages.quiz.contextLabel}>
      <p className="eyebrow">{messages.quiz.contextLabel}</p>
      {blocks.map((block, index) =>
        typeof block === "string" ? (
          <p key={index} dir={dirOf(block)}>
            <RichText text={block} />
          </p>
        ) : (
          <div className="exam-table-scroll" key={index}>
            <table className="exam-table">
              <thead>
                <tr>
                  {block.head.map((cell, column) => (
                    <th key={column} scope="col" dir={dirOf(cell)}>
                      <RichText text={cell} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, column) => (
                      <td key={column} dir={dirOf(cell)}>
                        <RichText text={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
      {earlier.length ? (
        <div className="exam-context-earlier">
          <p>{messages.quiz.earlierQuestions}</p>
          <ul>
            {earlier.map((prompt) => (
              <li key={prompt} dir={dirOf(prompt)}>
                <RichText text={prompt} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

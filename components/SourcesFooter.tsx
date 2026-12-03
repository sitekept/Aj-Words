import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { EXAM_IDS, type ExamId } from "@/lib/exams";
import { OFFICIAL_SOURCES, type OfficialSource } from "@/lib/sources";

// The official practice tests of each exam, linked on their own above the
// list of documents: the next step for a student who wants the real thing.
const PRACTICE_SOURCE_IDS: Record<ExamId, string> = {
  amirnet: "nite-amirnet-practice",
  yael: "nite-yael-preparation"
};

const PRACTICE_LABELS: Record<ExamId, string> = {
  amirnet: "Tests d’entraînement officiels AMIRNET",
  yael: "Tests d’entraînement officiels YAEL"
};

const findSource = (id: string) =>
  OFFICIAL_SOURCES.find((source) => source.id === id);

function ExternalAnchor({
  href,
  children
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="sr-only"> (nouvel onglet)</span>
    </a>
  );
}

/**
 * « Sources »: the official documents the chosen exam's content is built on,
 * at the foot of the library panel (on screen for both the desktop sidebar and
 * the mobile home). With no exam chosen, every source is listed.
 */
export function SourcesFooter({ exam }: { exam: ExamId | null }) {
  const sources: OfficialSource[] = OFFICIAL_SOURCES.filter(
    (source) => !source.exam || !exam || source.exam === exam
  );
  const practice = (exam ? [exam] : [...EXAM_IDS]).flatMap((id) => {
    const source = findSource(PRACTICE_SOURCE_IDS[id]);
    return source ? [{ exam: id, source }] : [];
  });

  if (!sources.length) {
    return null;
  }

  return (
    <section className="sources-footer" aria-labelledby="sources-title">
      <h2 className="sources-title" id="sources-title">
        Sources
      </h2>
      <p className="sources-honesty">
        Les exercices sont écrits pour AJ Words au format officiel des examens
        du NITE&nbsp;; aucune question d’examen officielle n’est reproduite.
      </p>
      {practice.length ? (
        <ul className="sources-practice">
          {practice.map(({ exam: id, source }) => (
            <li key={id}>
              <ExternalAnchor href={source.url}>
                <ExternalLink size={14} aria-hidden="true" />{" "}
                {PRACTICE_LABELS[id]}
              </ExternalAnchor>
            </li>
          ))}
        </ul>
      ) : null}
      {/* Expanded, not behind a <details>: citing the exact documents is the
          point of this footer. */}
      <h3 className="sources-subtitle" id="sources-documents-title">
        Documents officiels utilisés
      </h3>
      <ul className="sources-list" aria-labelledby="sources-documents-title">
        {sources.map((source) => (
          <li key={source.id}>
            <ExternalAnchor href={source.url}>
              {source.publisher} — {source.title}
            </ExternalAnchor>
            <small>{source.use}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

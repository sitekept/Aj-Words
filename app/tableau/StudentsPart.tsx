"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { localDay } from "@/lib/dashboard/days";
import {
  buildOverview,
  buildStudentDetail,
  type Ranked,
  type StudentRow
} from "@/lib/dashboard/overview";
import type { Problem } from "@/lib/dashboard/problems";
import {
  showCount,
  showDuration,
  showInstant,
  showNumber,
  showShare
} from "@/lib/dashboard/show";
import { Bars, DayChart, type BarItem } from "./charts";
import type { Names } from "./names";
import type { DashboardSource, StudentData, StudentsData } from "./source";
import { ProblemLine, toProblem, Waiting } from "./shared";
import styles from "./tableau.module.css";

const students = (n: number) => showCount(n, "élève", "élèves");
const answers = (n: number) => showCount(n, "réponse", "réponses");

interface Loaded extends StudentsData {
  today: string;
  at: Date;
  /** One student is read once, until the next refresh. */
  details: Map<string, StudentData>;
}

export function StudentsPart({ source }: { source: DashboardSource }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [names, setNames] = useState<Names | null>(null);
  const [openUid, setOpenUid] = useState<string | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    const now = new Date();
    const today = localDay(now);
    setLoading(true);
    setProblem(null);
    try {
      const data = await source.loadStudents(today);
      if (alive.current) {
        setLoaded({ ...data, today, at: now, details: new Map() });
      }
    } catch (error) {
      if (alive.current) {
        setProblem(toProblem(error));
      }
    }
    if (alive.current) {
      setLoading(false);
    }
  }, [source]);

  useEffect(() => {
    alive.current = true;
    void load();
    import("./names").then(
      ({ listTitle, cardLabel }) => alive.current && setNames({ listTitle, cardLabel }),
      () => undefined
    );
    return () => {
      alive.current = false;
    };
  }, [load]);

  const overview = useMemo(
    () => (loaded ? buildOverview(loaded.profiles, loaded.days, loaded.today) : null),
    [loaded]
  );

  return (
    <section className={styles.part} aria-busy={loading}>
      <div className={styles.partHeader}>
        <h2>Élèves connectés</h2>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          Actualiser
        </Button>
      </div>
      {loaded ? (
        <p className={styles.quiet}>
          7 derniers jours. Lu à{" "}
          {loaded.at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}.
          {loaded.partial ? " Seuls les élèves vus le plus récemment sont comptés." : ""}
        </p>
      ) : null}
      {problem ? <ProblemLine problem={problem} /> : null}
      {!loaded && loading ? <Waiting /> : null}

      {overview && overview.students === 0 ? (
        <p className={styles.empty}>
          Pas encore de données : aucun élève ne s’est connecté.
        </p>
      ) : null}

      {overview && loaded && overview.students > 0 ? (
        <div className={loading ? styles.stale : undefined}>
          <dl className={styles.tiles}>
            <Tile label="Élèves connectés" value={showNumber(overview.students)} />
            <Tile label="Actifs aujourd’hui" value={showNumber(overview.activeToday)} />
            <Tile label="Actifs en 7 jours" value={showNumber(overview.activeWeek)} />
            <Tile label="Nouveaux en 7 jours" value={showNumber(overview.newStudents)} />
            <Tile
              label="Revenus après une semaine"
              value={
                overview.returnedAfterWeek === null ? "—" : showShare(overview.returnedAfterWeek)
              }
            />
            <Tile label="Temps de révision" value={showDuration(overview.week.seconds)} />
          </dl>
          <p className={styles.quiet}>
            Actif : au moins une réponse ce jour-là. Le temps est approximatif.
          </p>

          <div className={styles.pair}>
            <DayChart title="Élèves actifs par jour" unit={students} points={overview.activeByDay} />
            <DayChart title="Réponses par jour" unit={answers} points={overview.answersByDay} />
          </div>
          <div className={styles.pair}>
            <Bars
              title="Listes les plus travaillées (réponses)"
              items={toBars(overview.topLists, names?.listTitle, students)}
            />
            <Bars
              title="Cartes les plus ratées (erreurs)"
              items={toBars(overview.topMissed, names?.cardLabel, students)}
            />
          </div>

          <h3 className={styles.listTitle}>Par élève</h3>
          <ul className={styles.students}>
            {overview.rows.map((row) => (
              <li key={row.uid}>
                <StudentLine
                  row={row}
                  open={openUid === row.uid}
                  onToggle={() => setOpenUid((uid) => (uid === row.uid ? null : row.uid))}
                />
                {openUid === row.uid ? (
                  <StudentPanel
                    // A refresh reads the open student again.
                    key={loaded.at.getTime()}
                    uid={row.uid}
                    today={loaded.today}
                    source={source}
                    cache={loaded.details}
                    names={names}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

const toBars = (
  ranked: Ranked[],
  name: ((id: string) => ReactNode) | undefined,
  note?: (students: number) => string
): BarItem[] =>
  ranked.map(({ id, count, students: people }) => ({
    key: id,
    label: name ? name(id) : "…",
    value: count,
    note: note?.(people)
  }));

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.tile}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function StudentLine({
  row,
  open,
  onToggle
}: {
  row: StudentRow;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button type="button" className={styles.student} aria-expanded={open} onClick={onToggle}>
      <span className={styles.studentName}>
        {/* The student's own words: text, isolated from what follows. */}
        <bdi>{row.firstName || "Sans prénom"}</bdi>
        <small>Dernière visite : {showInstant(row.lastSeenAt)}</small>
      </span>
      <span className={styles.studentFigures}>
        <span>{showCount(row.week.activeDays, "jour actif", "jours actifs")}</span>
        <span>{showCount(row.lists, "liste", "listes")}</span>
        <span>{showCount(row.week.sessions, "séance", "séances")}</span>
        <span>{showDuration(row.week.seconds)}</span>
        <span>{showCount(row.known, "connue", "connues")}</span>
        <span>{showCount(row.missed, "ratée", "ratées")}</span>
      </span>
    </button>
  );
}

function StudentPanel({
  uid,
  today,
  source,
  cache,
  names
}: {
  uid: string;
  today: string;
  source: DashboardSource;
  cache: Map<string, StudentData>;
  names: Names | null;
}) {
  const [data, setData] = useState<StudentData | null>(cache.get(uid) ?? null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (cache.has(uid)) {
      return;
    }
    let active = true;
    setProblem(null);
    source.loadStudent(uid).then(
      (found) => {
        cache.set(uid, found);
        if (active) {
          setData(found);
        }
      },
      (error) => active && setProblem(toProblem(error))
    );
    return () => {
      active = false;
    };
  }, [uid, source, cache, attempt]);

  const detail = useMemo(() => (data ? buildStudentDetail(data.days, today) : null), [data, today]);

  if (problem) {
    return (
      <div className={styles.panel}>
        <ProblemLine problem={problem} />
        <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
          Réessayer
        </Button>
      </div>
    );
  }
  if (!data || !detail) {
    return (
      <div className={styles.panel}>
        <Waiting />
      </div>
    );
  }
  if (detail.total.answers === 0) {
    return (
      <div className={styles.panel}>
        <p className={styles.empty}>Pas encore de données pour cet élève.</p>
      </div>
    );
  }

  const { total } = detail;
  return (
    <div className={styles.panel}>
      <p className={styles.quiet}>Depuis sa première visite.</p>
      <dl className={styles.tiles}>
        <Tile label="Jours actifs" value={showNumber(total.activeDays)} />
        <Tile label="Séances" value={showNumber(total.sessions)} />
        <Tile label="Temps" value={showDuration(total.seconds)} />
        <Tile label="Réponses justes" value={showShare(total.correct / total.answers)} />
        <Tile
          label="Score moyen"
          value={total.averageScore === null ? "—" : showShare(total.averageScore / 100)}
        />
        <Tile label="Appels au coach" value={showNumber(total.coach)} />
      </dl>
      <DayChart title="Réponses, 30 derniers jours" unit={answers} points={detail.answersByDay} />
      <div className={styles.pair}>
        <Bars title="Ses listes (réponses)" items={toBars(detail.lists, names?.listTitle)} />
        <Bars title="Ses cartes ratées (erreurs)" items={toBars(detail.missed, names?.cardLabel)} />
      </div>
      {detail.scores.length > 0 ? (
        <p>
          <strong>Derniers scores :</strong>{" "}
          {detail.scores.map((score) => showShare(score / 100)).join(", ")}
        </p>
      ) : null}
      {data.reports.length > 0 ? (
        <section className={styles.card}>
          <h3 className={styles.cardTitle}>Explications signalées</h3>
          <ul className={styles.reports}>
            {data.reports.map((report) => (
              <li key={report.id}>
                <strong>
                  <bdi>{names ? names.cardLabel(report.cardId) : "…"}</bdi>
                </strong>
                <span>
                  Réponse choisie : <bdi>{report.answer}</bdi>
                </span>
                <span>
                  Explication : <bdi>{report.why}</bdi>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

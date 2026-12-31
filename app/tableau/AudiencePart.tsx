"use client";

// Google Analytics: everyone who opens Mila, signed in or not. The right to
// read it is asked for by its own button, and lives as long as the page.

import { useEffect, useState } from "react";
import { Button, TextField } from "@/components/ui";
import { parsePropertyId } from "@/lib/dashboard/audience";
import { localDay } from "@/lib/dashboard/days";
import type { Problem } from "@/lib/dashboard/problems";
import { showChange, showCount, showDuration, showNumber } from "@/lib/dashboard/show";
import { Bars, DayChart } from "./charts";
import { ProblemLine, toProblem } from "./shared";
import type { AudienceData, DashboardSource } from "./source";
import styles from "./tableau.module.css";

// Not under `ajwords.v1.`: lib/locale.ts reads any such key as « a French
// tester already uses this device ».
const PROPERTY_KEY = "mila.tableau.property";

const visitors = (n: number) => showCount(n, "visiteur", "visiteurs");

const DEVICES: Record<string, string> = {
  mobile: "Téléphone",
  desktop: "Ordinateur",
  tablet: "Tablette"
};

const EVENTS: Record<string, string> = {
  list_open: "Liste ouverte",
  study_start: "Révision commencée",
  study_end: "Révision finie",
  exercise_done: "Exercice terminé",
  login: "Connexion",
  coach_open: "Coach ouvert",
  plan_created: "Plan d’examen créé",
  daily_done: "Séance du jour finie",
  push_accepted: "Rappel accepté"
};

const countryName = (id: string): string => {
  try {
    return (
      (/^[A-Z]{2}$/.test(id) && new Intl.DisplayNames("fr", { type: "region" }).of(id)) || "Inconnu"
    );
  } catch {
    return "Inconnu";
  }
};

export function AudiencePart({ source, demo }: { source: DashboardSource; demo: boolean }) {
  const [property, setProperty] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [data, setData] = useState<AudienceData | null>(null);
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  useEffect(() => {
    if (demo) {
      setProperty("00000");
      return;
    }
    try {
      setProperty(parsePropertyId(window.localStorage.getItem(PROPERTY_KEY) ?? ""));
    } catch {
      // Asked again at each visit.
    }
  }, [demo]);

  const saveProperty = (id: string | null) => {
    setProperty(id);
    setData(null);
    setProblem(null);
    if (demo) {
      return;
    }
    try {
      if (id === null) {
        window.localStorage.removeItem(PROPERTY_KEY);
      } else {
        window.localStorage.setItem(PROPERTY_KEY, id);
      }
    } catch {
      // Kept for this visit only.
    }
  };

  const show = async () => {
    if (property === null) {
      return;
    }
    setLoading(true);
    setProblem(null);
    try {
      if (!allowed) {
        await source.allowAnalytics();
        setAllowed(true);
      }
      setData(await source.loadAudience(property, localDay(new Date())));
    } catch (error) {
      const found = toProblem(error);
      if (found === "expired") {
        setAllowed(false);
      }
      setProblem(found === "cancelled" ? null : found);
    }
    setLoading(false);
  };

  const audience = data?.audience;
  const change = audience
    ? showChange(audience.current.visitors, audience.previous.visitors)
    : null;

  return (
    <section className={styles.part} aria-busy={loading}>
      <div className={styles.partHeader}>
        <h2>Audience</h2>
        {data ? (
          <Button variant="outline" size="sm" onClick={show} disabled={loading}>
            {allowed ? "Actualiser" : "Redonner l’autorisation"}
          </Button>
        ) : null}
      </div>
      <p className={styles.quiet}>
        Google Analytics, 28 derniers jours : tous les visiteurs, connectés ou non.
      </p>

      {property === null ? (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            const id = parsePropertyId(draft);
            setInvalid(id === null);
            if (id !== null) {
              saveProperty(id);
            }
          }}
        >
          <TextField
            id="tableau-property"
            label="Numéro de la propriété Google Analytics"
            value={draft}
            hint="Dans Google Analytics : Administration, Détails de la propriété. Des chiffres seulement, pas le code qui commence par G-. Il reste sur cet appareil."
            error={invalid ? "Ce numéro doit contenir des chiffres seulement." : undefined}
            onChange={setDraft}
          />
          <Button type="submit">Enregistrer</Button>
        </form>
      ) : null}

      {property !== null && !data ? (
        <div className={styles.form}>
          <Button onClick={show} disabled={loading}>
            {loading ? "Chargement…" : "Voir l’audience"}
          </Button>
          {demo ? null : (
            <p className={styles.quiet}>
              Google demandera l’autorisation de lire tes statistiques. Elle s’efface quand tu
              fermes la page.
            </p>
          )}
        </div>
      ) : null}

      {problem ? (
        <>
          <ProblemLine problem={problem} />
          {problem === "refused" ? (
            <p className={styles.quiet}>
              Autre cause possible : l’API Google Analytics Data n’est pas activée dans le projet
              Google Cloud.
            </p>
          ) : null}
        </>
      ) : null}

      {audience && data ? (
        audience.current.visitors === 0 ? (
          <p className={styles.empty}>Pas encore de données.</p>
        ) : (
          <div className={loading ? styles.stale : undefined}>
            <dl className={styles.tiles}>
              <div className={styles.tile}>
                <dt>Visiteurs</dt>
                <dd>{showNumber(audience.current.visitors)}</dd>
              </div>
              <div className={styles.tile}>
                <dt>Nouveaux visiteurs</dt>
                <dd>{showNumber(audience.current.newVisitors)}</dd>
              </div>
              <div className={styles.tile}>
                <dt>Visites</dt>
                <dd>{showNumber(audience.current.visits)}</dd>
              </div>
              <div className={styles.tile}>
                <dt>Durée moyenne d’une visite</dt>
                <dd>{showDuration(audience.current.seconds)}</dd>
              </div>
              <div className={styles.tile}>
                <dt>Ces 30 dernières minutes</dt>
                <dd>{showNumber(data.now)}</dd>
              </div>
            </dl>
            {change ? (
              <p className={styles.quiet}>
                Visiteurs : {change} par rapport aux 28 jours d’avant.
              </p>
            ) : null}
            <DayChart title="Visiteurs par jour" unit={visitors} points={audience.byDay} />
            <div className={styles.pair}>
              <Bars
                title="Pays (visiteurs)"
                items={audience.countries.map(({ id, value }) => ({
                  key: id,
                  label: countryName(id),
                  value
                }))}
              />
              <Bars
                title="Appareils (visiteurs)"
                items={audience.devices.map(({ id, value }) => ({
                  key: id,
                  label: DEVICES[id] ?? "Autre",
                  value
                }))}
              />
            </div>
            <Bars
              title="Ce que font les visiteurs (nombre de fois)"
              items={audience.events.map(({ id, value }) => ({
                key: id,
                label: EVENTS[id] ?? id,
                value
              }))}
            />
          </div>
        )
      ) : null}

      {property !== null && !demo ? (
        <Button variant="ghost" size="sm" onClick={() => saveProperty(null)}>
          Changer de propriété
        </Button>
      ) : null}
    </section>
  );
}

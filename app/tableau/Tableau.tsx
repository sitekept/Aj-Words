"use client";

// The maintainer's private dashboard: sign-in, right to read, then the
// figures. French only, and French whatever the language of the app on this
// device. `?demo=1` shows simulated figures without any account.

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import type { Problem } from "@/lib/dashboard/problems";
import { AudiencePart } from "./AudiencePart";
import type { Account } from "./connection";
import { ProblemLine, toProblem, Waiting } from "./shared";
import { demoSource, parseDemoMode, type DashboardSource, type DemoMode } from "./source";
import { StudentsPart } from "./StudentsPart";
import styles from "./tableau.module.css";

type Connection = typeof import("./connection");

export function Tableau() {
  // Undefined until the address is read, after mounting.
  const [demo, setDemo] = useState<DemoMode | null | undefined>(undefined);

  useEffect(() => setDemo(parseDemoMode(window.location.search)), []);

  return (
    <main className={styles.page} lang="fr" dir="ltr">
      {demo ? <p className={styles.demo}>Chiffres simulés</p> : null}
      {demo === undefined ? <Waiting /> : demo === null ? <Live /> : <Demo mode={demo} />}
    </main>
  );
}

function Demo({ mode }: { mode: DemoMode }) {
  const source = useMemo(() => demoSource(mode), [mode]);

  return mode === "refus" ? <Refused uid="exemple" /> : <Dashboard source={source} demo />;
}

type Access =
  | { step: "waiting" }
  | { step: "signed-out" }
  | { step: "refused"; uid: string }
  | { step: "open"; uid: string }
  | { step: "problem"; problem: Problem };

function Live() {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [access, setAccess] = useState<Access>({ step: "waiting" });
  const [signInProblem, setSignInProblem] = useState<Problem | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    import("./connection").then(
      (loaded) => {
        if (active) {
          setConnection(loaded);
          stop = loaded.watchAccount(setAccount);
        }
      },
      () => active && setAccess({ step: "problem", problem: "offline" })
    );
    return () => {
      active = false;
      stop?.();
    };
  }, [attempt]);

  const uid = account?.uid;
  useEffect(() => {
    if (!connection || account === undefined) {
      return;
    }
    if (uid === undefined) {
      setAccess({ step: "signed-out" });
      return;
    }
    let active = true;
    setAccess({ step: "waiting" });
    connection.isAdmin(uid).then(
      (admin) => active && setAccess({ step: admin ? "open" : "refused", uid }),
      (error) => active && setAccess({ step: "problem", problem: toProblem(error) })
    );
    return () => {
      active = false;
    };
    // `account` changes identity at each token refresh; its uid is what counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, uid, account === undefined, attempt]);

  const leave = useCallback(() => {
    connection?.leave().catch(() => undefined);
  }, [connection]);

  const signIn = async () => {
    setSignInProblem(null);
    try {
      await connection?.signIn();
    } catch (error) {
      const problem = toProblem(error);
      setSignInProblem(problem === "cancelled" ? null : problem);
    }
  };

  switch (access.step) {
    case "waiting":
      return <Waiting />;
    case "signed-out":
      return (
        <Notice title="Tableau de bord">
          <p>Page privée du créateur de Mila.</p>
          <Button onClick={signIn}>Continuer avec Google</Button>
          {signInProblem ? <ProblemLine problem={signInProblem} /> : null}
        </Notice>
      );
    case "refused":
      return <Refused uid={access.uid} onLeave={leave} />;
    case "problem":
      return (
        <Notice title="Tableau de bord">
          <ProblemLine problem={access.problem} />
          <Button
            onClick={() => {
              setAccess({ step: "waiting" });
              setAttempt((n) => n + 1);
            }}
          >
            Réessayer
          </Button>
        </Notice>
      );
    case "open":
      // A key per account: nothing read for one stays on screen for another.
      return connection ? (
        <Dashboard key={access.uid} source={connection.liveSource} onLeave={leave} />
      ) : (
        <Waiting />
      );
  }
}

function Dashboard({
  source,
  demo = false,
  onLeave
}: {
  source: DashboardSource;
  demo?: boolean;
  onLeave?: () => void;
}) {
  return (
    <>
      <header className={styles.header}>
        <h1>Tableau de bord</h1>
        {onLeave ? (
          <Button variant="outline" size="sm" onClick={onLeave}>
            Se déconnecter
          </Button>
        ) : null}
      </header>
      <StudentsPart source={source} />
      <AudiencePart source={source} demo={demo} />
    </>
  );
}

function Refused({ uid, onLeave }: { uid: string; onLeave?: () => void }) {
  return (
    <Notice title="Accès refusé">
      <p>Ce compte Google n’est pas administrateur de Mila.</p>
      <p>
        Pour l’ajouter, crée dans Firestore le document <code>admins/{uid}</code>.
      </p>
      {onLeave ? <Button onClick={onLeave}>Changer de compte</Button> : null}
    </Notice>
  );
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.notice}>
      <h1>{title}</h1>
      {children}
    </section>
  );
}

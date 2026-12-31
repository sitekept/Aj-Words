"use client";

import type { Problem } from "@/lib/dashboard/problems";
import { ProblemError } from "./source";
import styles from "./tableau.module.css";

const PROBLEMS: Record<Problem, string> = {
  refused: "La lecture a été refusée. Vérifie que ce compte est bien administrateur.",
  quota: "Le quota gratuit de Google est atteint pour le moment. Réessaie plus tard.",
  offline: "Google ne répond pas. Vérifie ta connexion, puis réessaie.",
  expired: "L’autorisation a expiré. Redonne-la pour continuer.",
  property: "Google Analytics ne connaît pas ce numéro de propriété.",
  "popup-blocked": "Le navigateur a bloqué la fenêtre de Google. Autorise-la, puis réessaie.",
  cancelled: "La fenêtre de Google a été fermée.",
  domain: "Cette adresse n’est pas autorisée dans Firebase (Authentication, domaines autorisés).",
  "other-account": "Choisis le même compte Google que celui de cette page.",
  error: "Quelque chose n’a pas marché. Réessaie."
};

export const toProblem = (error: unknown): Problem =>
  error instanceof ProblemError ? error.problem : "error";

export function ProblemLine({ problem }: { problem: Problem }) {
  return (
    <p className={styles.problem} role="alert">
      {PROBLEMS[problem]}
    </p>
  );
}

export function Waiting() {
  return (
    <p className={styles.quiet} role="status">
      Chargement…
    </p>
  );
}

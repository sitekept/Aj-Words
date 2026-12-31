import { ChevronDown, MessageCircleQuestion } from "lucide-react";
import { useMessages } from "@/lib/i18n/context";
import styles from "./coach.module.css";

/** In the library: that the coach exists, where its button is, what it says. */
export function CoachHome() {
  const t = useMessages().coach.home;
  return (
    <section className={styles.home} aria-labelledby="coach-title">
      <h3 id="coach-title" className={styles.name}>
        <MessageCircleQuestion size={20} aria-hidden="true" />
        {t.title}
      </h3>
      <p>{t.text}</p>
      <details>
        <summary>
          {t.example}
          <ChevronDown size={20} aria-hidden="true" />
        </summary>
        <p>{t.exampleAnswer}</p>
        <p className={styles.tip}>{t.exampleCoach}</p>
      </details>
    </section>
  );
}

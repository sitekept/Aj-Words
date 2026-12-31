"use client";

// A client component only because <BrandLogo> pulls in components/ui.tsx,
// which uses useLayoutEffect (like app/not-found.tsx).
import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { TaggedText } from "@/components/TaggedText";
import { FEEDBACK_EMAIL } from "@/lib/app-version";
import { MESSAGES } from "@/lib/i18n";
import { LOCALES, localeDirection } from "@/lib/locale";
import styles from "./conditions.module.css";

// Terms and privacy. Prerendered in every language: CSS shows the one of
// <html lang>, set before the first paint.
export function Conditions() {
  return (
    <main className={styles.page}>
      {LOCALES.map((locale) => {
        const t = MESSAGES[locale].legal;
        return (
          <article
            key={locale}
            className={`locale-only locale-only-${locale}`}
            lang={locale}
            dir={localeDirection(locale)}
          >
            <Link href="/" className={styles.back}>
              <BrandLogo /> {t.back}
            </Link>
            <h1>{t.title}</h1>
            <p className={styles.updated}>{t.updated}</p>
            {Object.entries(t.sections).map(([id, { title, ...texts }]) => (
              <section key={id}>
                <h2>{title}</h2>
                {Object.entries(texts).map(([key, text]) => (
                  <p key={key}>
                    <TaggedText
                      text={text}
                      tags={{ 1: (label) => <a href={`mailto:${FEEDBACK_EMAIL}`}>{label}</a> }}
                    />
                  </p>
                ))}
              </section>
            ))}
          </article>
        );
      })}
    </main>
  );
}

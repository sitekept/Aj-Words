"use client";

// A client component only because <BrandLogo> pulls in components/ui.tsx,
// which uses useLayoutEffect. The page itself needs no interactivity.
import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { cx } from "@/components/ui";
import { MESSAGES } from "@/lib/i18n";
import { LOCALES, localeDirection, type Locale } from "@/lib/locale";

// Mila serves a single route, so anything else is a mistyped or stale URL.
// Without this, Next's own English 404 showed through in a French app.
//
// Prerendered, so before any language is known: each text is in the markup in
// every language, and CSS shows the one of <html lang>, which the layout's
// inline script (lib/locale.ts) sets before the first paint.
const inLocale = (locale: Locale, className?: string) => ({
  className: cx(className, "locale-only", `locale-only-${locale}`),
  lang: locale,
  dir: localeDirection(locale)
});

export default function NotFound() {
  return (
    <main className="error-screen">
      <div className="error-card">
        <BrandLogo />
        {LOCALES.map((locale) => (
          <p key={locale} {...inLocale(locale, "eyebrow")}>
            {MESSAGES[locale].notFound.eyebrow}
          </p>
        ))}
        {LOCALES.map((locale) => (
          <h1 key={locale} {...inLocale(locale)}>
            {MESSAGES[locale].notFound.title}
          </h1>
        ))}
        {LOCALES.map((locale) => (
          <p key={locale} {...inLocale(locale)}>
            {MESSAGES[locale].notFound.body}
          </p>
        ))}
        <div className="error-actions">
          {LOCALES.map((locale) => (
            <Link
              key={locale}
              {...inLocale(locale, "button button-primary button-md")}
              href="/"
            >
              {MESSAGES[locale].notFound.home}
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}

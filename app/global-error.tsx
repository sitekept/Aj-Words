"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_LOCALE,
  LOCALE_INIT_SCRIPT,
  localeDirection,
  readLocaleResolution,
  type Locale
} from "@/lib/locale";

// The last line of defence: an error thrown by the root layout itself never
// reaches app/error.tsx, because that boundary lives *inside* the layout.
// This one replaces the whole document, so it ships its own <html>/<body> and
// cannot rely on globals.css having loaded.
export default function GlobalError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // This document replaces the root layout, its inline script included, so it
  // carries its own copy of the language behaviour: the same script for a
  // server-rendered page, and the same resolution for a client render (which
  // never runs an inline script — React only warns about it in development),
  // read in the state initialiser so the first frame already has the right
  // <html lang dir>. `suppressHydrationWarning` covers the server's "fr".
  // Its text is not translated yet.
  const [locale, setLocale] = useState<Locale>(() =>
    typeof window === "undefined"
      ? DEFAULT_LOCALE
      : (readLocaleResolution().locale ?? DEFAULT_LOCALE)
  );

  useEffect(() => {
    setLocale(readLocaleResolution().locale ?? DEFAULT_LOCALE);
  }, []);

  return (
    <html lang={locale} dir={localeDirection(locale)} suppressHydrationWarning>
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: "24px",
          background: "#fbf7ef",
          color: "#182d36",
          fontFamily:
            "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
        }}
      >
        <script dangerouslySetInnerHTML={{ __html: LOCALE_INIT_SCRIPT }} />
        <div style={{ maxWidth: "32rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "1.4rem", marginBottom: "0.5rem" }}>
            Mila n&rsquo;a pas pu démarrer
          </h1>
          <p style={{ color: "#657780", lineHeight: 1.5 }}>
            Tes listes restent enregistrées dans ce navigateur. Réessaie, ou
            recharge la page.
            {error.digest ? ` (${error.digest})` : ""}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "1rem",
              padding: "10px 18px",
              borderRadius: "10px",
              border: "none",
              background: "#2d6f68",
              color: "#fffcf4",
              fontWeight: 600,
              cursor: "pointer"
            }}
          >
            Réessayer
          </button>
        </div>
      </body>
    </html>
  );
}

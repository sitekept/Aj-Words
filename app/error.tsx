"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Download, RotateCcw } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui";
import { canEditLibrary } from "@/lib/app-mode";
import { APP_BUILD_LABEL, buildFeedbackUrl } from "@/lib/app-version";
import { wrapExportPayload } from "@/lib/export-format";
import { messagesFor } from "@/lib/i18n";
import { MessagesProvider } from "@/lib/i18n/context";
import { readLocaleResolution, type Locale } from "@/lib/locale";

// Without this, any render error in VocabularyApp (which is the whole app —
// one big client component behind a four-line page) left the tester on a blank
// white page: no explanation, no way back, and no way to tell us about it.
//
// Two things matter here beyond apologising. First, the tester's data is still
// in localStorage, and saying so plainly stops them assuming it is gone.
// Second, the diagnostic download has to work WITHOUT the store, since the store is the
// most likely thing to have just crashed — so it reads localStorage directly.
const STORAGE_KEY = "worddeck.v1.lists";

export default function AppError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [feedbackUrl, setFeedbackUrl] = useState<string | null>(null);
  // The language, read like the rest of the app (lib/locale.ts) — never
  // written: this page decides nothing. <html lang dir> is already set by the
  // layout's inline script. Its own text is not translated yet.
  const [locale, setLocale] = useState<Locale | null>(null);

  useEffect(() => {
    setLocale(readLocaleResolution().locale);
  }, []);

  useEffect(() => {
    // navigator is read inside the URL builder, so defer to the client.
    setFeedbackUrl(buildFeedbackUrl());
  }, []);

  useEffect(() => {
    console.error("Mila a rencontré une erreur :", error);
  }, [error]);

  const exportRawLists = () => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);

      // A diagnostic to attach to a bug report, not a restorable backup: the
      // app has no Import action. Re-parsed rather than string-spliced so
      // corrupt storage yields an empty-but-valid file instead of broken JSON.
      let lists: unknown[] = [];
      try {
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        lists = Array.isArray(parsed) ? parsed : [];
      } catch {
        lists = [];
      }

      const blob = new Blob([JSON.stringify(wrapExportPayload(lists))], {
        type: "application/json"
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const stamp = new Date().toISOString().slice(0, 10);
      link.download = `aj-words-diagnostic-${stamp}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      // Storage can be unreadable (Safari lockdown, blocked site data). There
      // is nothing useful to say here that the page does not already say.
    }
  };

  const page = (
    <main className="error-screen">
      <div className="error-card">
        <BrandLogo />
        <p className="eyebrow">
          <AlertTriangle size={15} aria-hidden="true" /> Une erreur est survenue
        </p>
        <h1>Mila s&rsquo;est arrêté net</h1>
        <p>
          {canEditLibrary ? (
            <>
              <strong>Tes listes sont intactes.</strong> Elles sont enregistrées
              dans ce navigateur, pas dans cette page — réessayer ne les efface
              pas.
            </>
          ) : (
            <>
              <strong>Ta progression est intacte.</strong> Elle est
              enregistrée dans ce navigateur, pas dans cette page — réessayer ne
              l&rsquo;efface pas.
            </>
          )}
        </p>
        <div className="error-actions">
          <Button icon={<RotateCcw size={18} />} onClick={reset}>
            Réessayer
          </Button>
          <Button
            variant="secondary"
            icon={<Download size={18} />}
            onClick={exportRawLists}
          >
            Enregistrer un diagnostic
          </Button>
        </div>
        <p className="field-hint">
          Si cela se reproduit, signale-le en précisant ce que tu faisais
          juste avant, et joins le diagnostic ci-dessus si tu l&rsquo;as
          enregistré. Version {APP_BUILD_LABEL}
          {error.digest ? ` · ${error.digest}` : ""}.
        </p>
        {feedbackUrl ? (
          <a href={feedbackUrl}>
            Donner mon avis
          </a>
        ) : null}
      </div>
    </main>
  );

  return <MessagesProvider messages={messagesFor(locale)}>{page}</MessagesProvider>;
}

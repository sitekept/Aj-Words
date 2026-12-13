"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Download, RotateCcw } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { TaggedText } from "@/components/TaggedText";
import { Button } from "@/components/ui";
import { canEditLibrary } from "@/lib/app-mode";
import { APP_BUILD_LABEL, buildFeedbackUrl } from "@/lib/app-version";
import { wrapExportPayload } from "@/lib/export-format";
import { messagesFor } from "@/lib/i18n";
import { MessagesProvider } from "@/lib/i18n/context";
import {
  DEFAULT_LOCALE,
  isLocale,
  readLocaleResolution,
  type Locale
} from "@/lib/locale";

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
  // The language — never written: this page decides nothing. <html lang dir>
  // already says which one the app was in (the layout's inline script, then
  // the app itself), and that is read first: a language that storage refused
  // to keep (a `?lang=he` link in a browser that blocks storage) exists
  // nowhere else once the link has left the address bar, and resolving again
  // would answer in French inside a right-to-left page.
  const [locale, setLocale] = useState<Locale | null>(null);
  const messages = messagesFor(locale);
  const t = messages.errors.page;

  useEffect(() => {
    const shown = document.documentElement.lang;
    setLocale(isLocale(shown) ? shown : readLocaleResolution().locale);
  }, []);

  useEffect(() => {
    // navigator is read inside the URL builder, so defer to the client.
    setFeedbackUrl(buildFeedbackUrl(messagesFor(locale)));
  }, [locale]);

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
          <AlertTriangle size={15} aria-hidden="true" /> {t.eyebrow}
        </p>
        <h1>{t.title}</h1>
        <p>
          <TaggedText
            text={canEditLibrary ? t.listsSafe : t.progressSafe}
            tags={{ 1: (text) => <strong>{text}</strong> }}
          />
        </p>
        <div className="error-actions">
          <Button icon={<RotateCcw size={18} />} onClick={reset}>
            {t.retry}
          </Button>
          <Button
            variant="secondary"
            icon={<Download size={18} />}
            onClick={exportRawLists}
          >
            {t.diagnostic}
          </Button>
        </div>
        <p className="field-hint">{t.hint(APP_BUILD_LABEL, error.digest ?? "")}</p>
        {feedbackUrl ? <a href={feedbackUrl}>{t.feedback}</a> : null}
      </div>
    </main>
  );

  return (
    <MessagesProvider locale={locale ?? DEFAULT_LOCALE} messages={messages}>
      {page}
    </MessagesProvider>
  );
}

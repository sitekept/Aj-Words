import { Fragment, useEffect } from "react";
import { Check } from "lucide-react";
import { GoogleButton } from "@/components/account/GoogleButton";
import { BrandLogo } from "@/components/BrandLogo";
import { Button, cx } from "@/components/ui";
import { MESSAGES } from "@/lib/i18n";
import { useMessages } from "@/lib/i18n/context";
import { LOCALES, localeDirection, type Locale } from "@/lib/locale";

/** Focus target when the « Langue » control reopens this screen. */
export const LANGUAGE_PICKER_HEADING_ID = "language-picker-title";

interface LanguagePickerProps {
  /** The language in use when the screen is reopened to change it, else null. */
  currentLocale: Locale | null;
  onChoose: (locale: Locale) => void;
  /** Present only when changing language: goes back without changing anything. */
  onCancel?: () => void;
  /** Chooses this language and opens Google. Absent: no account here. */
  onSignIn?: (locale: Locale) => void;
}

/**
 * The very first screen, shown instead of everything else until a language
 * is known (lib/locale.ts), on every width. Bilingual by nature: each
 * language's text is written in that language and carries its own `lang` and
 * `dir`, whatever the language of the document.
 */
export function LanguagePicker({
  currentLocale,
  onChoose,
  onCancel,
  onSignIn
}: LanguagePickerProps) {
  const messages = useMessages();
  const changing = Boolean(onCancel);

  // Reopened from the « Langue » control, whose button has just unmounted:
  // focus would otherwise drop to <body>.
  useEffect(() => {
    if (changing) {
      document.getElementById(LANGUAGE_PICKER_HEADING_ID)?.focus();
    }
  }, [changing]);

  return (
    <section
      className="language-picker"
      aria-labelledby={LANGUAGE_PICKER_HEADING_ID}
    >
      <div className="language-picker-brand">
        <BrandLogo />
        <strong>Mila</strong>
      </div>
      <h1
        className="language-picker-title"
        id={LANGUAGE_PICKER_HEADING_ID}
        tabIndex={-1}
      >
        {LOCALES.map((locale, index) => (
          <Fragment key={locale}>
            {index > 0 ? (
              <span className="language-picker-separator"> · </span>
            ) : null}
            <span
              className="language-picker-prompt"
              lang={locale}
              dir={localeDirection(locale)}
            >
              {MESSAGES[locale].language.prompt}
            </span>
          </Fragment>
        ))}
      </h1>

      <ul className="language-choices">
        {LOCALES.map((locale) => {
          const text = MESSAGES[locale].language;
          const isCurrent = locale === currentLocale;
          return (
            <li key={locale}>
              <button
                type="button"
                className={cx(
                  "language-choice",
                  isCurrent && "language-choice-current"
                )}
                lang={locale}
                dir={localeDirection(locale)}
                aria-current={isCurrent ? "true" : undefined}
                onClick={() => onChoose(locale)}
              >
                <span className="language-choice-name">{text.name}</span>
                <span className="language-choice-description">
                  {text.description}
                </span>
                {isCurrent ? (
                  <span className="language-choice-badge">
                    <Check size={14} aria-hidden="true" /> {text.current}
                  </span>
                ) : null}
              </button>
              {onSignIn ? (
                <GoogleButton
                  className="language-sign-in"
                  lang={locale}
                  dir={localeDirection(locale)}
                  onClick={() => onSignIn(locale)}
                >
                  {MESSAGES[locale].account.signIn}
                </GoogleButton>
              ) : null}
            </li>
          );
        })}
      </ul>

      {changing ? (
        <div className="language-picker-actions">
          <Button variant="ghost" onClick={onCancel}>
            {messages.language.cancel}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

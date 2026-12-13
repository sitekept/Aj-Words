import { BrandLogo } from "@/components/BrandLogo";
import { MESSAGES } from "@/lib/i18n";
import { LOCALES, localeDirection } from "@/lib/locale";

/**
 * The loading screen, which is also the server render: nothing translated may
 * be rendered before the language is known, so its text is in the markup in
 * every language and CSS shows the one of <html lang>, which the inline
 * script (lib/locale.ts LOCALE_INIT_SCRIPT) sets before the first paint.
 */
export function LoadingScreen() {
  return (
    <main className="loading-screen">
      <div className="loading-card">
        <BrandLogo />
        <span>
          {LOCALES.map((locale) => (
            <span
              key={locale}
              className={`locale-only locale-only-${locale}`}
              lang={locale}
              dir={localeDirection(locale)}
            >
              {MESSAGES[locale].app.loading}
            </span>
          ))}
        </span>
      </div>
    </main>
  );
}

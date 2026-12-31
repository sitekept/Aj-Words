import type { Metadata, Viewport } from "next";
import { WebAnalytics } from "@/components/WebAnalytics";
import { canEditLibrary } from "@/lib/app-mode";
import { NEXT_ENABLED } from "@/lib/features";
import { LOCALE_INIT_SCRIPT } from "@/lib/locale";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "@fontsource-variable/nunito";
// Hebrew letters (Nunito has none). Imported only: the font-family rule that
// uses it, under html[lang="he"], belongs to the right-to-left stylesheet.
import "@fontsource-variable/rubik";
import "./globals.css";

const localServiceWorkerResetScript = `
  (function () {
    var host = window.location.hostname;
    var isLocal =
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      /^10\\./.test(host) ||
      /^172\\.(1[6-9]|2[0-9]|3[0-1])\\./.test(host) ||
      /^192\\.168\\./.test(host) ||
      /\\.local$/.test(host);

    if (!isLocal) {
      return;
    }

    var cleanups = [];

    if ("serviceWorker" in navigator) {
      cleanups.push(
        navigator.serviceWorker
          .getRegistrations()
          .then(function (registrations) {
            return Promise.all(
              registrations.map(function (registration) {
                return registration.unregister();
              })
            );
          })
          .catch(function () {})
      );
    }

    if ("caches" in window) {
      cleanups.push(
        caches
          .keys()
          .then(function (keys) {
            return Promise.all(
              keys
                .filter(function (key) {
                  return key.indexOf("aj-words") === 0;
                })
                .map(function (key) {
                  return caches.delete(key);
                })
            );
          })
          .catch(function () {})
      );
    }

    var resetKey = "ajwords.local-sw-reset";
    var resetAlreadyRequested = false;

    try {
      resetAlreadyRequested = sessionStorage.getItem(resetKey) === "1";
    } catch (error) {}

    if (
      navigator.serviceWorker &&
      navigator.serviceWorker.controller &&
      !resetAlreadyRequested
    ) {
      try {
        sessionStorage.setItem(resetKey, "1");
      } catch (error) {}
      Promise.all(cleanups).finally(function () {
        window.location.replace(window.location.href);
      });
    }
  })();
`;
const shouldResetLocalServiceWorker = process.env.NODE_ENV !== "production";

// Same reason the welcome copy is gated: a curated build cannot honour
// "crée tes listes", and this string is the page description and the share
// card's subtitle, so it is the first promise a tester reads.
const APP_PROMISE = canEditLibrary
  ? "Crée tes listes de vocabulaire, révise-les en cartes mémo et teste ta mémoire."
  : "Révise tes listes de vocabulaire en cartes mémo et teste ta mémoire.";
// Once accounts exist (lib/features.ts), only a student without one keeps everything here.
const APP_DESCRIPTION = `${APP_PROMISE} ${
  NEXT_ENABLED
    ? "Sans compte, ta progression reste sur ton appareil."
    : "Tout reste sur ton appareil."
}`;

// Where the app is served from. Needed for absolute Open Graph URLs: without a
// metadataBase, the share card's image resolves relative to nothing and the
// link previews as a bare URL. Vercel exposes the deployment host at build
// time; the localhost fallback keeps local builds working.
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
  ? process.env.NEXT_PUBLIC_SITE_URL
  : process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Mila",
  description: APP_DESCRIPTION,
  applicationName: "Mila",
  manifest: "/manifest.webmanifest",
  // This is a PRIVATE beta: the link is handed to testers, not published.
  // Remove this block when the app goes public.
  robots: { index: false, follow: false },
  openGraph: {
    type: "website",
    locale: "fr_FR",
    siteName: "Mila",
    title: "Mila — apprends ton vocabulaire",
    description: APP_DESCRIPTION,
    url: "/"
  },
  twitter: {
    card: "summary_large_image",
    title: "Mila — apprends ton vocabulaire",
    description: APP_DESCRIPTION
  },
  appleWebApp: {
    capable: true,
    title: "Mila",
    statusBarStyle: "default"
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }
    ]
  }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // The theme script (lib/theme.ts) rewrites theme-color for the dark theme.
  themeColor: "#fffaf3",
  colorScheme: "light dark"
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // data-theme, lang and dir are set by the inline scripts before React
    // hydrates, so the attributes legitimately differ from the server HTML.
    // With no language known yet (the language screen), the document stays
    // lang="fr" dir="ltr".
    <html lang="fr" dir="ltr" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: LOCALE_INIT_SCRIPT }} />
        {shouldResetLocalServiceWorker ? (
          <script
            dangerouslySetInnerHTML={{ __html: localServiceWorkerResetScript }}
          />
        ) : null}
        {children}
        <WebAnalytics />
      </body>
    </html>
  );
}

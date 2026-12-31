import type { NextConfig } from "next";
import packageJson from "./package.json" with { type: "json" };
import { FIREBASE_CONFIG, REGISTERED_APP_CHECK_KEY } from "./lib/account/firebase-config.ts";
import { isNextEnabled, parseCoachMode } from "./lib/features.ts";

// A static CSP, deliberately without a nonce. Nonces require per-request
// generation via middleware, which forces dynamic rendering — this app is
// fully static and its service worker caches the navigation response, so a
// nonce would buy nothing and risk the offline path.
//
// 'unsafe-inline' on script-src is unavoidable: Next's hydration payload ships
// as inline <script> whose content changes every build, so no stable hash
// exists. That is an acceptable trade here — the production bundle has no
// eval, no dangerouslySetInnerHTML (the only inline script, the local
// service-worker reset in app/layout.tsx, is dev-only) and loads no
// third-party script, Google's aside once the features of lib/features.ts are
// on (see `studentSources`). (Vercel Web Analytics, on the production deployment
// only, is first-party: its script and beacons are same-origin routes under
// /_vercel/insights/, so 'self' covers them; see `analyticsEnabled` below.)
// ('unsafe-eval' is added in development only, for React
// Refresh; see `scriptSrc` below.) The real hardening is everything else: nothing can be
// framed, no plugins, no base-tag injection, no form posting or network call
// to a foreign origin.
// When cloud sync is configured, its Supabase origin must be reachable by the
// browser (auth, REST). We read the same public env var the client uses and add
// ONLY that exact origin to connect-src — the strict default (connect-src
// 'self') is kept whenever sync is off. The anonymous usage events
// (lib/useUsageTracking.ts) get the same treatment: the origin of
// NEXT_PUBLIC_USAGE_URL, and nothing when it is unset.
const originOf = (raw: string | undefined) => {
  try {
    return raw ? new URL(raw).origin : null;
  } catch {
    return null;
  }
};

const supabaseOrigin = originOf(process.env.NEXT_PUBLIC_SUPABASE_URL);
const usageOrigin = originOf(process.env.NEXT_PUBLIC_USAGE_URL);

// The switches of lib/features.ts. Production (since 2026-12-31) and the preview
// of the `mila-ia` branch get the new features with the real coach; everywhere
// else (a local build, the tests) they need a variable set by hand. An explicit
// value always wins: NEXT_PUBLIC_MILA_NEXT=0 on Vercel, then a redeploy, turns
// everything off again.
const isReleased =
  process.env.VERCEL_ENV === "production" ||
  (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "mila-ia");
const nextFlag = process.env.NEXT_PUBLIC_MILA_NEXT || (isReleased ? "1" : "");
const aiFlag = process.env.NEXT_PUBLIC_MILA_AI || (isReleased ? "live" : "");
const nextEnabled = isNextEnabled(nextFlag);
const appCheckKey =
  process.env.NEXT_PUBLIC_APP_CHECK_KEY ||
  (nextEnabled && isReleased ? REGISTERED_APP_CHECK_KEY : "");

// The Google origins, read in the installed SDK (node_modules/@firebase/*) and
// opened only by the feature that calls them. Nothing here applies while the
// new features are off: the headers are then exactly those of before.
interface PolicySources {
  script: string[];
  connect: string[];
  frame: string[];
  img: string[];
}

// auth: the popup's helper script and its hidden iframe, then the two REST
// APIs (sign-in, token refresh). firestore: one host, streaming included.
const accountSources: PolicySources = {
  script: ["https://apis.google.com"],
  connect: [
    "https://identitytoolkit.googleapis.com",
    "https://securetoken.googleapis.com",
    "https://firestore.googleapis.com"
  ],
  frame: [`https://${FIREBASE_CONFIG.authDomain}`],
  img: []
};

const studentSources = (): PolicySources => {
  const sources: PolicySources = {
    script: [...accountSources.script],
    connect: [
      ...accountSources.connect,
      // messaging (reminders): the browser's installation id, then its token.
      "https://firebaseinstallations.googleapis.com",
      "https://fcmregistrations.googleapis.com"
    ],
    frame: [...accountSources.frame],
    // The Google profile picture.
    img: ["https://lh3.googleusercontent.com"]
  };

  // analytics (lib/track.ts) only runs on the production domain: its config,
  // gtag.js, then the hits (www. or region1.google-analytics.com, by region).
  if (process.env.VERCEL_ENV === "production") {
    sources.script.push("https://www.googletagmanager.com");
    sources.connect.push("https://firebase.googleapis.com", "https://*.google-analytics.com");
    sources.img.push("https://*.google-analytics.com");
  }

  if (parseCoachMode(aiFlag, nextEnabled) === "live") {
    sources.connect.push("https://firebasevertexai.googleapis.com");
  }

  // app-check with reCAPTCHA Enterprise, started only with a site key.
  if (appCheckKey) {
    sources.script.push("https://www.google.com/recaptcha/", "https://www.gstatic.com/recaptcha/");
    sources.connect.push(
      "https://content-firebaseappcheck.googleapis.com",
      "https://www.google.com/recaptcha/"
    );
    sources.frame.push("https://www.google.com/recaptcha/", "https://recaptcha.google.com/recaptcha/");
  }

  return sources;
};

// The private dashboard has its own policy: the account, plus the Google
// Analytics Data API that no student's page may call.
const dashboardSources: PolicySources = {
  ...accountSources,
  connect: [...accountSources.connect, "https://analyticsdata.googleapis.com"]
};

const NO_SOURCES: PolicySources = { script: [], connect: [], frame: [], img: [] };

// `next dev` compiles modules through React Refresh, whose runtime evaluates
// code as a string — so a CSP without 'unsafe-eval' kills hot reloading AND
// hydration, leaving the dev server stuck on the loading screen with an
// EvalError in the console. The production CSP must not carry 'unsafe-eval',
// so it is added for development only. This value is resolved when the config
// is loaded: `next dev` sets NODE_ENV to "development", `next build` to
// "production", so the shipped build can never pick it up.
const isDev = process.env.NODE_ENV === "development";

const scriptSrc = [
  "'self'",
  "'unsafe-inline'",
  ...(isDev ? ["'unsafe-eval'"] : [])
].join(" ");

const contentSecurityPolicy = (extra: PolicySources) => [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  `script-src ${[scriptSrc, ...extra.script].join(" ")}`,
  // React style={} props and Next's injected <style> blocks.
  "style-src 'self' 'unsafe-inline'",
  // data: for the pairing QR code (a GIF data URL in components/SyncDeviceModal).
  ["img-src 'self' data:", ...extra.img].join(" "),
  "font-src 'self' data:",
  `connect-src ${[
    ...new Set(["'self'", supabaseOrigin, usageOrigin, ...extra.connect].filter(Boolean))
  ].join(" ")}`,
  // Without this line, frames follow default-src: this site only.
  ...(extra.frame.length > 0 ? [`frame-src 'self' ${extra.frame.join(" ")}`] : []),
  "media-src 'self'",
  // Service-worker registration (/sw.js).
  "worker-src 'self'",
  "manifest-src 'self'"
].join("; ");

const securityHeaders = [
  {
    key: "X-Content-Type-Options",
    value: "nosniff"
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin"
  },
  {
    key: "Content-Security-Policy",
    value: contentSecurityPolicy(nextEnabled ? studentSources() : NO_SOURCES)
  },
  {
    // The app needs none of these. speechSynthesis (TTS) is not gated by
    // Permissions-Policy, so muting everything here costs no feature.
    key: "Permissions-Policy",
    value: [
      "accelerometer=()",
      "camera=()",
      "geolocation=()",
      "gyroscope=()",
      "magnetometer=()",
      "microphone=()",
      "payment=()",
      "usb=()"
    ].join(", ")
  },
  {
    // Ignored by browsers over plain http, so this is inert on the LAN/dev
    // hosts and only takes effect on the HTTPS deployment. No "preload": that
    // commits the whole domain and is painful to walk back.
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains"
  }
];

// Surface the build identity to the client. `package.json` holds the version
// and Vercel exposes the commit SHA, but neither reaches the browser on its
// own — and a beta tester who reports a bug has to be able to say which build
// they were on.
const appVersion = packageJson.version;
const appCommit = (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7);

// Vercel Web Analytics runs on the production deployment only (lib/analytics.ts).
// Off Vercel — dev, a local `next start`, Playwright — its /_vercel/insights/
// route does not exist, and preview deployments must not count as users.
const analyticsEnabled = process.env.VERCEL_ENV === "production" ? "1" : "";

const nextConfig: NextConfig = {
  // `next dev` would write an AGENTS.md at the root: CLAUDE.md is the guide here.
  agentRules: false,
  experimental: { agentUpgrade: false },
  env: {
    NEXT_PUBLIC_APP_VERSION: appVersion,
    NEXT_PUBLIC_APP_COMMIT: appCommit,
    NEXT_PUBLIC_ANALYTICS: analyticsEnabled,
    NEXT_PUBLIC_MILA_NEXT: nextFlag,
    NEXT_PUBLIC_MILA_AI: aiFlag,
    NEXT_PUBLIC_APP_CHECK_KEY: appCheckKey
  },
  allowedDevOrigins: [
    "localhost",
    "127.0.0.1",
    "0.0.0.0",
    "10.*.*.*",
    "172.*.*.*",
    "192.168.*.*",
    "*.local"
  ],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders
      },
      // After the general rule: for the same header, the last match wins.
      ...(nextEnabled
        ? [
            {
              source: "/tableau",
              headers: [
                {
                  key: "Content-Security-Policy",
                  value: contentSecurityPolicy(dashboardSources)
                },
                { key: "X-Robots-Tag", value: "noindex, nofollow" }
              ]
            }
          ]
        : []),
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8"
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate"
          }
        ]
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600"
          }
        ]
      }
    ];
  }
};

export default nextConfig;

// Vercel Web Analytics gate (see components/WebAnalytics.tsx).
//
// `NEXT_PUBLIC_ANALYTICS` is injected by next.config.ts at build time: "1" only
// when the build runs on Vercel for the production deployment
// (VERCEL_ENV === "production"). Everywhere else — `npm run dev`, a local
// `npm run build && npm run start`, Playwright, preview deployments — it is
// empty, so no analytics script is requested (it would 404 off Vercel).
export const isAnalyticsEnabled = (): boolean =>
  process.env.NEXT_PUBLIC_ANALYTICS === "1";

/**
 * The URL reported for a page view, reduced to origin + path: `?list=<id>` and
 * any fragment (`#pair=` codes) never leave the device. Returns the input
 * unchanged if it does not parse.
 */
export const stripUrlForAnalytics = (raw: string): string => {
  try {
    const url = new URL(raw);
    return `${url.origin}${url.pathname}`;
  } catch {
    return raw;
  }
};

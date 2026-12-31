// The switches of lib/features.ts, and what next.config.ts makes of them: with
// the new features off, the site must answer with the headers it always had.

import assert from "node:assert/strict";
import { test } from "node:test";
import { isNextEnabled, parseCoachMode } from "./features.ts";

const VARIABLES = [
  "NEXT_PUBLIC_MILA_NEXT",
  "NEXT_PUBLIC_MILA_AI",
  "NEXT_PUBLIC_APP_CHECK_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_USAGE_URL",
  "VERCEL_ENV",
  "VERCEL_GIT_COMMIT_REF",
  "NODE_ENV"
] as const;

type Env = Partial<Record<(typeof VARIABLES)[number], string>>;
type Rule = { source: string; headers: Array<{ key: string; value: string }> };

let loads = 0;

/** next.config.ts, evaluated afresh as a build with this environment would. */
const buildWith = async (env: Env) => {
  const before = VARIABLES.map((name) => [name, process.env[name]] as const);
  for (const name of VARIABLES) delete process.env[name];
  Object.assign(process.env, env);
  try {
    loads += 1;
    const { default: config } = await import(`../next.config.ts?load=${loads}`);
    const rules: Rule[] = await config.headers();
    const csp = (source: string) =>
      rules
        .find((rule) => rule.source === source)
        ?.headers.find(({ key }) => key === "Content-Security-Policy")?.value;
    return { env: config.env as Record<string, string>, rules, csp };
  } finally {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
};

// The headers in production before the new features, copied from the site.
const HEADERS_OF_BEFORE: Rule[] = [
  {
    source: "/(.*)",
    headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Content-Security-Policy",
        value:
          "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' https://usage.example; media-src 'self'; worker-src 'self'; manifest-src 'self'"
      },
      {
        key: "Permissions-Policy",
        value:
          "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()"
      },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }
    ]
  },
  {
    source: "/sw.js",
    headers: [
      { key: "Content-Type", value: "application/javascript; charset=utf-8" },
      { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }
    ]
  },
  {
    source: "/manifest.webmanifest",
    headers: [{ key: "Cache-Control", value: "public, max-age=3600" }]
  }
];

test("only the exact values switch something on", () => {
  assert.equal(isNextEnabled("1"), true);
  for (const value of [undefined, "", "0", "true"]) assert.equal(isNextEnabled(value), false);
  assert.equal(parseCoachMode("live", true), "live");
  assert.equal(parseCoachMode("mock", true), "mock");
  assert.equal(parseCoachMode("live", false), "off");
  assert.equal(parseCoachMode("LIVE", true), "off");
});

for (const env of [
  // The way back: one variable, then a redeploy.
  { VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "main", NEXT_PUBLIC_MILA_NEXT: "0" },
  // Off Vercel: a local build, the tests.
  {},
  { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "other" },
  // The coach without the rest, and a site key, open nothing either.
  { NEXT_PUBLIC_MILA_AI: "live", NEXT_PUBLIC_APP_CHECK_KEY: "key" },
  { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "mila-ia", NEXT_PUBLIC_MILA_NEXT: "0" }
] satisfies Env[]) {
  test(`features off, headers unchanged to the byte: ${JSON.stringify(env)}`, async () => {
    const build = await buildWith({
      ...env,
      NODE_ENV: "production",
      NEXT_PUBLIC_USAGE_URL: "https://usage.example/rest"
    });
    assert.equal(isNextEnabled(build.env.NEXT_PUBLIC_MILA_NEXT), false);
    assert.equal(JSON.stringify(build.rules), JSON.stringify(HEADERS_OF_BEFORE));
  });
}

test("the preview of mila-ia gets the features with the real coach", async () => {
  const build = await buildWith({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "mila-ia" });
  assert.equal(build.env.NEXT_PUBLIC_MILA_NEXT, "1");
  assert.equal(build.env.NEXT_PUBLIC_MILA_AI, "live");
  const csp = build.csp("/(.*)") ?? "";
  assert.match(csp, /script-src 'self' 'unsafe-inline' https:\/\/apis\.google\.com /);
  assert.match(csp, /frame-src 'self' https:\/\/ajwordsmila\.firebaseapp\.com /);
  // App Check, with the registered site key.
  assert.match(build.env.NEXT_PUBLIC_APP_CHECK_KEY, /^6L/);
  assert.match(csp, /https:\/\/content-firebaseappcheck\.googleapis\.com/);
  assert.match(csp, /img-src 'self' data: https:\/\/lh3\.googleusercontent\.com;/);
  assert.match(csp, /https:\/\/firebasevertexai\.googleapis\.com/);
  // Not Analytics: nothing calls it here.
  assert.doesNotMatch(csp, /googletagmanager|google-analytics/);
});

test("production gets the features with the real coach", async () => {
  const build = await buildWith({ VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "main" });
  assert.equal(build.env.NEXT_PUBLIC_MILA_NEXT, "1");
  assert.equal(build.env.NEXT_PUBLIC_MILA_AI, "live");
  assert.match(build.env.NEXT_PUBLIC_APP_CHECK_KEY, /^6L/);
  const csp = build.csp("/(.*)") ?? "";
  assert.match(csp, /https:\/\/firebasevertexai\.googleapis\.com/);
  assert.match(csp, /https:\/\/www\.googletagmanager\.com/);
});

test("a local build has no App Check key: Google refuses localhost", async () => {
  const build = await buildWith({ NEXT_PUBLIC_MILA_NEXT: "1", NEXT_PUBLIC_MILA_AI: "live" });
  assert.equal(build.env.NEXT_PUBLIC_APP_CHECK_KEY, "");
  assert.doesNotMatch(build.csp("/(.*)") ?? "", /recaptcha|appcheck/);
});

test("each origin opens with the feature that calls it", async () => {
  const build = await buildWith({
    VERCEL_ENV: "production",
    NEXT_PUBLIC_MILA_NEXT: "1",
    NEXT_PUBLIC_MILA_AI: "live",
    NEXT_PUBLIC_APP_CHECK_KEY: "key"
  });
  const csp = build.csp("/(.*)") ?? "";
  for (const origin of [
    "https://firebasevertexai.googleapis.com",
    "https://content-firebaseappcheck.googleapis.com",
    "https://www.gstatic.com/recaptcha/",
    "https://www.googletagmanager.com",
    "https://*.google-analytics.com"
  ]) {
    assert.ok(csp.includes(origin), origin);
  }
  assert.doesNotMatch(csp, /unsafe-eval/);
});

test("the Analytics reading API opens for the private page only", async () => {
  const build = await buildWith({ VERCEL_ENV: "production", NEXT_PUBLIC_MILA_NEXT: "1" });
  assert.doesNotMatch(build.csp("/(.*)") ?? "", /analyticsdata/);
  assert.match(build.csp("/tableau") ?? "", /https:\/\/analyticsdata\.googleapis\.com/);
  assert.doesNotMatch(build.csp("/tableau") ?? "", /googletagmanager/);
  // Listed after the general rule, or the general one would win.
  const sources = build.rules.map(({ source }) => source);
  assert.ok(sources.indexOf("/tableau") > sources.indexOf("/(.*)"));
});

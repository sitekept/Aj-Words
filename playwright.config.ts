import { defineConfig, devices } from "@playwright/test";

// The suite runs against the PRODUCTION server (`next build` + `next start`):
// the service worker only registers in production, and dev actively unregisters
// it (see CLAUDE.md, "PWA & the dev service-worker gotcha").
//
// The app ships in two shapes from one codebase (lib/app-mode.ts), so the suite
// runs once per shape — `npm run e2e` chains `playwright test`, the same with
// E2E_CURATED=1, then with E2E_NEXT=1:
//
//   default        the authoring build; every spec but the curated-*.spec.ts
//   E2E_CURATED=1  the curated-library build, which is what beta testers get;
//                  curated-library.spec.ts and curated-language.spec.ts only
//   E2E_NEXT=1     the curated build with the new features on and a simulated
//                  coach (lib/features.ts); mila-next.spec.ts only
//
// Separate passes rather than servers side by side, because every build writes to
// `.next`. Giving the curated one its own `distDir` worked but made Next rewrite
// `next-env.d.ts` and `tsconfig.json` on every run, and left eslint scanning a
// second build directory — three config files churning for one output folder.
const curated = process.env.E2E_CURATED === "1";
const next = process.env.E2E_NEXT === "1";

// The app asks for its language on a first visit (lib/locale.ts). Every spec
// written before the Hebrew version expects the French app straight away, so
// both passes start from a storage that already holds the French choice. Init
// scripts in the specs only write a key when it is absent, so this never
// collides with them. e2e/language.spec.ts opts out with an empty storage.
const FRENCH_STORAGE_STATE = {
  cookies: [],
  origins: [
    {
      origin: "http://localhost:3000",
      localStorage: [{ name: "ajwords.v1.locale", value: "fr" }]
    }
  ]
};
const CURATED_SPEC = /curated-(library|language)\.spec\.ts/;
const NEXT_SPEC = /mila-next\.spec\.ts/;

const desktop = {
  ...devices["Desktop Chrome"],
  viewport: { width: 1440, height: 1000 }
};

// Chromium-based mobile profile: iPhone-ish dimensions with touch and mobile
// emulation. Below 760px the app hides the library panel when a list is
// selected, and below 520px the topbar actions lose their labels — which is
// exactly where a locked build is easiest to get wrong.
const mobile = {
  ...devices["Desktop Chrome"],
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    storageState: FRENCH_STORAGE_STATE,
    trace: "retain-on-failure"
  },
  webServer: {
    // A made-up App Check key: with one, as in production, starting Firebase asks
    // Google for its script, and a spec sees whether that comes too early.
    command: next
      ? "NEXT_PUBLIC_APP_CHECK_KEY=e2e npm run build:next && npm run start"
      : curated
        ? "npm run build:curated && npm run start"
        : "npm run build && npm run start",
    url: "http://localhost:3000",
    // Never reuse. The passes serve DIFFERENT builds on the same port, so a
    // leftover server would silently test the wrong one — which has already
    // happened once, with an offline spec failing against a stale server.
    // Failing loudly on a busy port is the cheaper outcome.
    reuseExistingServer: false,
    timeout: 300_000
  },
  projects: next
    ? [
        { name: "next", testMatch: NEXT_SPEC, use: desktop },
        { name: "next-mobile", testMatch: NEXT_SPEC, use: mobile }
      ]
    : curated
      ? [
          { name: "curated", testMatch: CURATED_SPEC, use: desktop },
          { name: "curated-mobile", testMatch: CURATED_SPEC, use: mobile }
        ]
      : [
          { name: "desktop", testIgnore: [CURATED_SPEC, NEXT_SPEC], use: desktop },
          { name: "mobile", testIgnore: [CURATED_SPEC, NEXT_SPEC], use: mobile }
        ]
});

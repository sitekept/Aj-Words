// Light / dark theme. The preference is « Système » by default (follows the
// device's prefers-color-scheme) or forced light or dark from the topbar
// button. The resolved theme is written to <html data-theme>, which the
// tokens in app/globals.css key on. Never throws.

export const THEME_PREFERENCES = ["system", "light", "dark"] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];

const THEME_STORAGE_KEY = "ajwords.v1.theme";

/** <meta name="theme-color"> per resolved theme: the page background. */
const THEME_COLORS = { light: "#fffaf3", dark: "#16120f" } as const;

const DARK_QUERY = "(prefers-color-scheme: dark)";

export const isThemePreference = (value: unknown): value is ThemePreference =>
  typeof value === "string" &&
  (THEME_PREFERENCES as readonly string[]).includes(value);

export const nextThemePreference = (current: ThemePreference): ThemePreference =>
  THEME_PREFERENCES[(THEME_PREFERENCES.indexOf(current) + 1) % THEME_PREFERENCES.length];

export const readThemePreference = (): ThemePreference => {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : "system";
  } catch {
    return "system";
  }
};

export const writeThemePreference = (preference: ThemePreference) => {
  try {
    if (preference === "system") {
      window.localStorage.removeItem(THEME_STORAGE_KEY);
    } else {
      window.localStorage.setItem(THEME_STORAGE_KEY, preference);
    }
  } catch {
    // The choice still applies until the page is closed.
  }
};

export const systemPrefersDark = () => {
  try {
    return window.matchMedia(DARK_QUERY).matches;
  } catch {
    return false;
  }
};

export const applyTheme = (preference: ThemePreference) => {
  const dark = preference === "dark" || (preference === "system" && systemPrefersDark());
  const theme = dark ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", THEME_COLORS[theme]);
};

/** Calls `onChange` when the device switches between light and dark. */
export const watchSystemTheme = (onChange: () => void) => {
  try {
    const query = window.matchMedia(DARK_QUERY);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  } catch {
    return () => undefined;
  }
};

/**
 * Inline <script> run before the first paint (app/layout.tsx), so a dark
 * device never flashes the light page. Mirrors `applyTheme`, which cannot be
 * imported there: it runs before any bundle.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY
)});var d=p==="dark"||(p!=="light"&&window.matchMedia(${JSON.stringify(
  DARK_QUERY
)}).matches);var t=d?"dark":"light";document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name="theme-color"]');if(m){m.setAttribute("content",t==="dark"?${JSON.stringify(
  THEME_COLORS.dark
)}:${JSON.stringify(THEME_COLORS.light)});}}catch(e){}})();`;

/**
 * Build-time app mode.
 *
 * AJ Words ships in two shapes from one codebase:
 *
 * - **Authoring** (the default, flag absent): the full app. `npm run dev`,
 *   `npm test`, `npm run e2e` and the maintainer's own machine all run here.
 *   The bundled lists are authored by editing
 *   lib/builtin-vocabulary-data.json directly.
 *
 * - **Curated library** (`NEXT_PUBLIC_CURATED_LIBRARY=1`): the beta build.
 *   Testers study the lists that ship in the bundle and nothing else — every
 *   path that would add, change or remove list content is hidden. (There is no
 *   user-facing import, export or share path in either build.)
 *
 * Why a flag rather than deleting the editing UI: 9 of the 14 Playwright spec
 * files build their fixtures through "Nouvelle liste" — deleting it would take
 * most of the suite with it. (The bundled library itself is now edited by hand
 * in lib/builtin-vocabulary-data.json.) A curated build also shows only the
 * bundled lists: local lists left by an earlier build stay stored, out of sight. Dropping the env var is also how this is reverted at
 * public launch.
 *
 * `NEXT_PUBLIC_*` is inlined by Next at build time, so this is a constant in the
 * bundle, not a runtime lookup — and it is NOT a permission. The app is
 * client-side with no server and no accounts: this closes the path, it does not
 * lock the door. That is the right trade for a beta among people you know.
 */
export const CURATED_LIBRARY = process.env.NEXT_PUBLIC_CURATED_LIBRARY === "1";

/** Can the person using this build change what is in the library? */
export const canEditLibrary = !CURATED_LIBRARY;

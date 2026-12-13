import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

// The app always speaks to the learner with « tu ». This scans the source of
// every file that holds interface copy — the French dictionary
// (lib/i18n/fr/) included, where the texts now live — and fails on a « vous »
// / « votre » / « vos », or on a verb in « -ez » (« Choisissez »,
// « Touchez »…), outside comments. The Hebrew dictionary is not French: not
// scanned.
//
// Card content is deliberately out of scope: a translation may well contain
// « vous » (lib/builtin-vocabulary-data.json, lib/demo-list.ts), and
// lib/sources.ts carries the exact titles of official documents.

const ROOT = new URL("../", import.meta.url);

const EXCLUDED_LIB = new Set([
  "builtin-vocabulary.ts",
  "demo-list.ts",
  "sources.ts"
]);

// Words ending in « -ez » that are not a verb addressed to the learner.
const EZ_ALLOWED = new Set(["chez", "assez", "nez", "rez"]);

const sourceFiles = (): string[] => {
  const pick = (dir: string, keep: (name: string) => boolean) =>
    readdirSync(new URL(dir, ROOT))
      // Cloud-sync conflict copies (« QuizRunner 2.tsx ») are stale snapshots.
      .filter((name) => !/ \d\.\w+$/.test(name) && keep(name))
      .map((name) => `${dir}${name}`);

  return [
    ...pick("components/", (name) => name.endsWith(".tsx")),
    ...pick("app/", (name) => /\.tsx?$/.test(name)),
    ...pick(
      "lib/",
      (name) => name.endsWith(".ts") && !name.endsWith(".test.ts") && !EXCLUDED_LIB.has(name)
    ),
    ...pick("lib/i18n/", (name) => name.endsWith(".ts")),
    ...pick("lib/i18n/fr/", (name) => name.endsWith(".ts"))
  ];
};

// Blanks out block comments (JSX `{/* */}` included) and line comments, keeping
// the line count so a failure points at the right line. A `//` right after a
// colon or a quote is a URL or a string, not a comment.
const stripComments = (source: string) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

const FORMAL = /(?<!\p{L})(vous|votre|vos)(?!\p{L})/iu;
const EZ_WORD = /(?<!\p{L})(\p{L}+ez)(?!\p{L})/giu;

test("interface copy always says « tu », never « vous »", () => {
  const files = sourceFiles();
  assert.ok(files.length > 20, `only ${files.length} files scanned`);
  assert.ok(
    files.filter((file) => file.startsWith("lib/i18n/fr/")).length >= 20,
    "the French dictionary is scanned"
  );
  assert.ok(!files.some((file) => file.startsWith("lib/i18n/he/")), "Hebrew is not French");

  const offenders: string[] = [];
  for (const file of files) {
    const lines = stripComments(readFileSync(new URL(file, ROOT), "utf8")).split("\n");
    lines.forEach((line, index) => {
      const formal = line.match(FORMAL);
      if (formal) {
        offenders.push(`${file}:${index + 1} « ${formal[1]} »`);
      }
      for (const [, word] of line.matchAll(EZ_WORD)) {
        if (!EZ_ALLOWED.has(word.toLowerCase())) {
          offenders.push(`${file}:${index + 1} « ${word} »`);
        }
      }
    });
  }

  assert.deepEqual(offenders, []);
});

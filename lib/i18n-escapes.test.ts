import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

// docs/hebrew-version/i18n-api.md §3: in the dictionary, a character nobody
// can see is written as its escape (` `, ` `, `‏`…), never
// pasted. A pasted no-break space looks like a space in every editor, so the
// next edit — or a formatter — turns « Recommencer » back into a breaking
// phrase without anyone noticing, and the French version changes silently.
//
// U+00A0 no-break space, U+202F narrow no-break space, U+200B–U+200F zero-width
// characters and direction marks, U+202A–U+202E and U+2066–U+2069 direction
// embeddings and isolates, U+2060 word joiner, U+FEFF byte-order mark.
const INVISIBLE = /[  ​-‏‪-‮⁠⁦-⁩﻿]/;

const ROOT = new URL("../", import.meta.url);

const dictionaryFiles = (): string[] =>
  ["lib/i18n/fr/", "lib/i18n/he/"].flatMap((dir) =>
    readdirSync(new URL(dir, ROOT))
      // Cloud-sync conflict copies (« quiz 2.ts ») are stale snapshots.
      .filter((name) => name.endsWith(".ts") && !/ \d\.\w+$/.test(name))
      .map((name) => `${dir}${name}`)
  );

test("the dictionary writes invisible characters as escapes", () => {
  const files = dictionaryFiles();
  assert.ok(files.length > 40, "both languages are scanned");

  const offenders: string[] = [];
  for (const file of files) {
    readFileSync(new URL(file, ROOT), "utf8")
      .split("\n")
      .forEach((line, index) => {
        if (INVISIBLE.test(line)) {
          const code = line.match(INVISIBLE)![0].codePointAt(0)!.toString(16).padStart(4, "0");
          offenders.push(`${file}:${index + 1} holds a raw U+${code.toUpperCase()}`);
        }
      });
  }

  assert.deepEqual(offenders, []);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { linkHandle } from "./open-window.ts";

test("a link's window counts as closed once the student is back for a while", () => {
  let focus = true;
  let now = 0;
  const handle = linkHandle(() => focus, () => now);
  now = 60_000;
  assert.equal(handle.closed, false, "the tab has not opened yet");
  focus = false;
  assert.equal(handle.closed, false);
  focus = true;
  assert.equal(handle.closed, false, "just back: Google's answer may be on its way");
  now += 7_000;
  assert.equal(handle.closed, false);
  focus = false;
  assert.equal(handle.closed, false, "gone again to finish");
  focus = true;
  assert.equal(handle.closed, false);
  now += 8_000;
  assert.equal(handle.closed, true);
});

// /tableau shipped without it, and its button did nothing behind AdBlock.
for (const file of ["lib/account/client.ts", "app/tableau/connection.ts"]) {
  test(`${file} opens every Google window through withWindowOpen`, () => {
    const source = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    const calls = source.match(/\w+WithPopup\(/g) ?? [];
    const wrapped =
      source.match(/withWindowOpen\(\(\) =>\s*(?:authModule\.)?\w+WithPopup\(/g) ?? [];
    assert.ok(calls.length > 0);
    assert.equal(wrapped.length, calls.length);
  });
}

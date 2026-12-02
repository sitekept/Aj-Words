import test from "node:test";
import assert from "node:assert/strict";
import {
  EXPORT_APP_ID,
  EXPORT_VERSION,
  wrapExportPayload
} from "./export-format.ts";

test("the envelope is the wire format the import path validates", () => {
  // These two values gate parseExportPayload. Changing either one orphans
  // every backup already saved.
  assert.equal(EXPORT_APP_ID, "aj-words");
  assert.equal(EXPORT_VERSION, 1);
});

test("wrapExportPayload produces an envelope the import path accepts", () => {
  // The error screen's diagnostic download must use the tagged envelope, not
  // the bare localStorage array, so the file stays parseable by tooling.
  const payload = wrapExportPayload([{ id: "a", title: "Liste" }]);

  assert.deepEqual(payload, {
    app: "aj-words",
    version: 1,
    lists: [{ id: "a", title: "Liste" }]
  });
  assert.equal(Array.isArray(payload.lists), true);
});

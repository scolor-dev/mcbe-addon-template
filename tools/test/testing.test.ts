import assert from "node:assert/strict";
import { test } from "node:test";
import { parseGameTestEvent } from "../lib/testing.ts";

test("parses GameTest framework output", () => {
  assert.deepEqual(parseGameTestEvent("Running 6 tests with tag 'addon'..."), { kind: "running", count: 6 });
  assert.deepEqual(parseGameTestEvent("Running 1 test with tag 'x'..."), { kind: "running", count: 1 });
  assert.deepEqual(parseGameTestEvent("No tests found for tag 'x'"), { kind: "no-tests" });
  assert.deepEqual(parseGameTestEvent("onTestStructureLoaded: greeting:a"), { kind: "started", name: "greeting:a" });
  assert.deepEqual(parseGameTestEvent("onTestPassed: greeting:a"), { kind: "passed", name: "greeting:a" });
  assert.deepEqual(parseGameTestEvent("onTestFailed: greeting:b - value: expected 1, got 2"), {
    kind: "failed",
    name: "greeting:b",
    message: "value: expected 1, got 2",
  });
  assert.deepEqual(parseGameTestEvent("onTestFailed: greeting:c"), {
    kind: "failed",
    name: "greeting:c",
    message: "failed",
  });
  assert.equal(parseGameTestEvent("[Scripting] hello"), undefined);
});

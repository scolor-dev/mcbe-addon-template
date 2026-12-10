import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { writeJUnit } from "../lib/junit.ts";
import { tempDir } from "./helpers.ts";

test("writeJUnit counts results and escapes XML", async () => {
  const file = join(await tempDir(), "out", "r.xml");
  await writeJUnit(
    file,
    "suite",
    [
      { name: "ok", classname: "c", status: "passed" },
      { name: "bad <one>", classname: "c", status: "failed", message: 'expected "a" & got <b>' },
      { name: "later", classname: "c", status: "skipped" },
    ],
    "log & <stuff>",
  );
  const xml = await readFile(file, "utf8");
  assert.match(xml, /tests="3" failures="1" skipped="1"/);
  assert.match(xml, /name="bad &lt;one&gt;"/);
  assert.match(xml, /message="expected &quot;a&quot; &amp; got &lt;b&gt;"/);
  assert.match(xml, /<system-out>log &amp; &lt;stuff&gt;<\/system-out>/);
  assert.ok(!/<b>/.test(xml));
});

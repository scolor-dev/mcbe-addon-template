import assert from "node:assert/strict";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { mirrorDir, readJson, writeJson } from "../lib/fsx.ts";
import { tempDir } from "./helpers.ts";

test("writeJson / readJson round-trip with trailing newline", async () => {
  const dir = await tempDir();
  const file = join(dir, "nested", "a.json");
  await writeJson(file, { a: [1, 2] });
  assert.equal(await readFile(file, "utf8"), '{\n  "a": [\n    1,\n    2\n  ]\n}\n');
  assert.deepEqual(await readJson(file), { a: [1, 2] });
});

test("mirrorDir copies new/changed files, removes stale ones, skips unchanged", async () => {
  const dir = await tempDir();
  const from = join(dir, "from");
  const to = join(dir, "to");
  await mkdir(join(from, "sub"), { recursive: true });
  await writeFile(join(from, "a.txt"), "A");
  await writeFile(join(from, "sub", "b.txt"), "B");

  assert.deepEqual(await mirrorDir(from, to), { copied: 2, removed: 0 });
  assert.equal(await readFile(join(to, "sub", "b.txt"), "utf8"), "B");

  // Unchanged → nothing copied (mtime untouched).
  const before = (await stat(join(to, "a.txt"))).mtimeMs;
  assert.deepEqual(await mirrorDir(from, to), { copied: 0, removed: 0 });
  assert.equal((await stat(join(to, "a.txt"))).mtimeMs, before);

  // Same size, different content → copied. Stale file → removed.
  await writeFile(join(from, "a.txt"), "Z");
  await writeFile(join(to, "stale.txt"), "old");
  assert.deepEqual(await mirrorDir(from, to), { copied: 1, removed: 1 });
  assert.equal(await readFile(join(to, "a.txt"), "utf8"), "Z");
  await assert.rejects(stat(join(to, "stale.txt")));
});

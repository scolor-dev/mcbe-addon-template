import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { bdsDownloadUrl, detectRuntime, isProblemLine, parseLine } from "../lib/bds.ts";

test("parseLine extracts level and message", () => {
  const l = parseLine("[2026-12-09 03:49:37:748 ERROR] [Scripting] boom");
  assert.equal(l.level, "ERROR");
  assert.equal(l.message, "[Scripting] boom");
  assert.equal(parseLine("onTestPassed: a:b").message, "onTestPassed: a:b");
  assert.equal(parseLine("onTestPassed: a:b").level, undefined);
});

test("isProblemLine", () => {
  const p = (raw: string) => isProblemLine(parseLine(raw));
  assert.ok(p("[2026-12-09 03:49:37:748 ERROR] [Scripting] [BP] Error: boom"));
  assert.ok(p("[2026-12-09 03:36:01:458 WARN] Configured pack (id: x, version: 0.1.0) was not found and was ignored"));
  assert.ok(p("[2026-12-09 03:36:01:458 WARN] [Json] invalid value at x"));
  assert.ok(!p("[2026-12-09 03:49:35:781 INFO] Server started."));
  assert.ok(!p("[2026-12-09 03:49:35:781 WARN] [Scripting] user console.warn output"));
});

test("bdsDownloadUrl", () => {
  assert.equal(
    bdsDownloadUrl("1.26.70.3", "linux"),
    "https://www.minecraft.net/bedrockdedicatedserver/bin-linux/bedrock-server-1.26.70.3.zip",
  );
  assert.match(bdsDownloadUrl("1.27.0.20", "win", true), /bin-win-preview\/bedrock-server-1\.27\.0\.20\.zip$/);
});

const saved = process.env["BDS_RUNTIME"];
afterEach(() => {
  if (saved === undefined) delete process.env["BDS_RUNTIME"];
  else process.env["BDS_RUNTIME"] = saved;
});

test("detectRuntime honours BDS_RUNTIME=docker", () => {
  process.env["BDS_RUNTIME"] = "docker";
  assert.deepEqual(detectRuntime(), { kind: "docker", platform: "linux" });
});

test("detectRuntime picks the platform build", () => {
  delete process.env["BDS_RUNTIME"];
  const r = detectRuntime();
  if (process.platform === "win32") assert.deepEqual(r, { kind: "native", platform: "win" });
  else if (process.platform === "linux" && process.arch === "x64")
    assert.deepEqual(r, { kind: "native", platform: "linux" });
  else assert.equal(r.kind, "docker");
});

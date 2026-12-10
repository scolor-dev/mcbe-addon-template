import { join } from "node:path";
import {
  BdsServer,
  type BdsLine,
  type BdsRuntime,
  detectRuntime,
  enableExperiments,
  ensureBds,
  isProblemLine,
  prepareWorld,
  STARTED_RE,
  TEST_SERVER_PROPERTIES,
} from "./bds.ts";
import { build } from "./build.ts";
import { type AddonConfig } from "./config.ts";
import { type TestCaseResult, writeJUnit, writeStepSummary } from "./junit.ts";
import { log } from "./log.ts";
import { readManifests } from "./manifest.ts";
import { paths } from "./paths.ts";

/** Tag every GameTest gets via test/gametest/framework.ts. */
export const GAMETEST_TAG = "addon";

export interface RunOptions {
  build: boolean;
  /** Print the full server log. */
  verbose: boolean;
}

async function setup(config: AddonConfig) {
  const runtime = detectRuntime();
  if (runtime.kind === "docker") log.dim("  BDS runs in Docker (linux/amd64) on this machine");
  const dir = await ensureBds(config.bds.version, runtime.platform);
  // Natively, avoid clashing with a server/game already bound to 19132.
  const port = runtime.kind === "native" ? 40000 + Math.floor(Math.random() * 10000) : 19132;
  return { runtime, dir, port };
}

function problemsIn(lines: BdsLine[], config: AddonConfig): BdsLine[] {
  const ignore = config.test.ignoreLogPatterns.map((p) => new RegExp(p));
  return lines.filter((l) => isProblemLine(l) && !ignore.some((re) => re.test(l.raw)));
}

async function boot(dir: string, runtime: BdsRuntime, config: AddonConfig, verbose: boolean): Promise<BdsServer> {
  const server = BdsServer.start(dir, runtime, { echo: verbose });
  try {
    await server.waitFor(STARTED_RE, config.test.startupTimeoutSec * 1000);
  } catch (err) {
    if (!verbose) for (const l of server.lines.slice(-40)) console.log(l.raw);
    server.kill();
    throw err;
  }
  return server;
}

function printProblems(problems: BdsLine[]): void {
  for (const p of problems) log.error(p.raw);
}

// ---------------------------------------------------------------------------
// Smoke test
// ---------------------------------------------------------------------------

/**
 * Boots BDS with the production packs (no experiments) and fails on any content-log error,
 * missing pack, or script exception during startup + a short settle period.
 */
export async function runSmoke(config: AddonConfig, opts: RunOptions): Promise<boolean> {
  log.step("Smoke test (BDS)");
  const started = performance.now();
  const out = opts.build ? await build(config, { mode: "production", tests: false }) : undefined;
  const m = await readManifests();
  const { runtime, dir, port } = await setup(config);
  const dist = out ?? {
    bp: join(paths.distPacks, `${config.name}_BP`),
    rp: join(paths.distPacks, `${config.name}_RP`),
  };

  await prepareWorld(dir, {
    levelName: "smoke",
    fresh: true,
    ownedPrefix: `${config.name}_`,
    packs: [
      { dir: dist.bp, kind: "behavior", manifest: m.bp },
      { dir: dist.rp, kind: "resource", manifest: m.rp },
    ],
    serverProperties: { ...TEST_SERVER_PROPERTIES, "server-port": port },
  });

  const cases: TestCaseResult[] = [];
  const server = await boot(dir, runtime, config, opts.verbose);
  await new Promise((r) => setTimeout(r, config.test.smokeSettleSec * 1000));
  await server.stop();

  const bpLoaded = server.lines.some((l) => /Pack Stack/.test(l.raw) && l.raw.includes(m.bp.header.uuid));
  cases.push({
    name: "behavior pack is loaded",
    classname: "smoke",
    status: bpLoaded ? "passed" : "failed",
    message: bpLoaded ? undefined : `Pack ${m.bp.header.uuid} did not appear in the pack stack`,
  });
  const problems = problemsIn(server.lines, config);
  cases.push({
    name: "no content log errors",
    classname: "smoke",
    status: problems.length ? "failed" : "passed",
    message: problems.map((p) => p.message).join("\n") || undefined,
  });

  const duration = Math.round((performance.now() - started) / 100) / 10;
  const log_ = server.lines.map((l) => l.raw).join("\n");
  await writeJUnit(join(paths.distTestResults, "smoke.xml"), "smoke", cases, log_);
  await writeStepSummary("BDS smoke test", cases);

  const ok = cases.every((c) => c.status === "passed");
  if (ok) log.success(`Smoke test passed (${duration}s)`);
  else {
    printProblems(problems);
    if (!bpLoaded) log.error(cases[0]!.message!);
    log.error("Smoke test failed (full log: dist/test-results/smoke.xml)");
  }
  return ok;
}

// ---------------------------------------------------------------------------
// GameTest
// ---------------------------------------------------------------------------

export type GameTestEvent =
  | { kind: "running"; count: number }
  | { kind: "no-tests" }
  | { kind: "started"; name: string }
  | { kind: "passed"; name: string }
  | { kind: "failed"; name: string; message: string };

/** Interprets one BDS log message emitted by the GameTest framework. */
export function parseGameTestEvent(message: string): GameTestEvent | undefined {
  let m: RegExpExecArray | null;
  if ((m = /Running (\d+) tests? with tag/.exec(message))) return { kind: "running", count: Number(m[1]) };
  if (/No tests found for tag/.test(message)) return { kind: "no-tests" };
  if ((m = /^onTestStructureLoaded: (\S+)/.exec(message))) return { kind: "started", name: m[1]! };
  if ((m = /^onTestPassed: (\S+)/.exec(message))) return { kind: "passed", name: m[1]! };
  if ((m = /^onTestFailed: (\S+?)(?: - (.*))?$/.exec(message))) {
    return { kind: "failed", name: m[1]!, message: m[2] ?? "failed" };
  }
  return undefined;
}

/**
 * Boots BDS twice: once to create the world, then again with the "Beta APIs" experiment
 * patched into level.dat, and runs every GameTest tagged `addon`.
 */
export async function runGameTests(config: AddonConfig, opts: RunOptions & { tag?: string }): Promise<boolean> {
  log.step("GameTest (BDS)");
  const started = performance.now();
  const out = opts.build ? await build(config, { mode: "development", tests: true }) : undefined;
  const m = await readManifests();
  const { runtime, dir, port } = await setup(config);
  const dist = out ?? {
    bp: join(paths.distPacks, `${config.name}_BP`),
    rp: join(paths.distPacks, `${config.name}_RP`),
    test: join(paths.distPacks, `${config.name}_TEST`),
  };

  const world = await prepareWorld(dir, {
    levelName: "gametest",
    fresh: true,
    ownedPrefix: `${config.name}_`,
    packs: [
      { dir: dist.bp, kind: "behavior", manifest: m.bp },
      { dir: dist.test!, kind: "behavior", manifest: m.test },
      { dir: dist.rp, kind: "resource", manifest: m.rp },
    ],
    serverProperties: { ...TEST_SERVER_PROPERTIES, "server-port": port },
  });

  // Pass 1: generate the world. Errors here are expected (Beta APIs are not enabled yet).
  log.dim("  creating world…");
  const first = await boot(dir, runtime, config, false);
  await first.stop();
  await enableExperiments(world, ["gametest"]);

  // Pass 2: run the tests.
  log.dim("  running tests…");
  const server = await boot(dir, runtime, config, opts.verbose);
  const results = new Map<string, TestCaseResult>();
  const startedTests = new Set<string>();
  let expected: number | undefined;
  let noTests = false;

  const done = new Promise<void>((resolve) => {
    const check = () => {
      if (noTests || (expected !== undefined && results.size >= expected)) resolve();
    };
    server.onLine((l) => {
      const ev = parseGameTestEvent(l.message);
      if (ev?.kind === "running") expected = ev.count;
      else if (ev?.kind === "no-tests") noTests = true;
      else if (ev?.kind === "started") startedTests.add(ev.name);
      else if (ev?.kind === "passed") {
        results.set(ev.name, { name: ev.name, classname: "gametest", status: "passed" });
        if (!opts.verbose) log.success(ev.name);
      } else if (ev?.kind === "failed") {
        results.set(ev.name, { name: ev.name, classname: "gametest", status: "failed", message: ev.message });
        if (!opts.verbose) log.error(`${ev.name} — ${ev.message}`);
      }
      check();
    });
  });

  // Keep the test area loaded even though no player is online.
  server.send("tickingarea add circle 0 0 0 4 addon_gametest true");
  const tag = opts.tag ?? GAMETEST_TAG;
  server.send(`gametest runset ${tag}`);

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<"timeout">((r) => {
    timer = setTimeout(() => r("timeout"), config.test.gametestTimeoutSec * 1000);
  });
  const outcome = await Promise.race([done.then(() => "done" as const), timeout]);
  clearTimeout(timer);
  await server.stop();

  // Tests that started but never reported back.
  for (const name of startedTests) {
    if (!results.has(name)) {
      results.set(name, { name, classname: "gametest", status: "failed", message: "did not finish (timeout)" });
    }
  }
  const cases = [...results.values()].sort((a, b) => a.name.localeCompare(b.name));

  const problems = problemsIn(server.lines, config);
  if (problems.length) {
    cases.push({
      name: "no content log errors",
      classname: "gametest",
      status: "failed",
      message: problems.map((p) => p.message).join("\n"),
    });
  }
  if (outcome === "timeout") {
    cases.push({
      name: "gametest run finished",
      classname: "gametest",
      status: "failed",
      message: `Timed out after ${config.test.gametestTimeoutSec}s (${results.size}/${expected ?? "?"} tests reported)`,
    });
  }

  const duration = Math.round((performance.now() - started) / 100) / 10;
  await writeJUnit(
    join(paths.distTestResults, "gametest.xml"),
    "gametest",
    cases,
    server.lines.map((l) => l.raw).join("\n"),
  );
  await writeStepSummary("GameTest", cases);

  if (noTests) {
    log.warn(`No GameTests found (tag "${tag}").`);
    return problems.length === 0;
  }
  const failed = cases.filter((c) => c.status === "failed");
  const passed = cases.filter((c) => c.status === "passed").length;
  if (failed.length) {
    printProblems(problems);
    for (const f of failed.filter((c) => c.classname !== "gametest" || !results.has(c.name))) {
      log.error(`${f.name}: ${f.message ?? ""}`);
    }
    log.error(`GameTest: ${passed} passed, ${failed.length} failed (${duration}s)`);
    return false;
  }
  log.success(`GameTest: ${passed} passed (${duration}s)`);
  return true;
}

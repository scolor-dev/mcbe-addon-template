import { defineCommand } from "../lib/command.ts";
import { loadConfig } from "../lib/config.ts";
import { localBin, run } from "../lib/exec.ts";
import { log } from "../lib/log.ts";
import { readManifests, validateManifests } from "../lib/manifest.ts";
import { syncAll } from "./sync.ts";

interface Step {
  name: string;
  run: () => Promise<boolean>;
}

const tool = (bin: string, args: string[]) => async () => (await run(localBin(bin), args)) === 0;

export default defineCommand({
  name: "check",
  summary: "Static analysis: types, lint, formatting, manifest validation",
  description:
    "Runs every static check CI runs, and reports all failures at the end:\n" +
    "  1. tsc (game scripts + tests)      2. tsc (tools)\n" +
    "  ·  unit tests of the toolchain (tools/test, node:test)\n" +
    "  3. ESLint                          4. Prettier\n" +
    "  5. addon.config.json + manifest validation (uuids, versions, stable-only APIs)\n" +
    "  6. manifests in sync with package.json",
  options: {
    fix: { type: "boolean", description: "Apply ESLint/Prettier fixes and re-sync manifests" },
    only: { type: "string", value: "<names>", description: "Comma separated subset: types,unit,lint,format,manifest" },
  },
  examples: ["npm run check", "npm run check -- --fix", "npm run check -- --only lint,format"],
  async run({ values }) {
    const fix = Boolean(values["fix"]);
    const only = (values["only"] as string | undefined)?.split(",").map((s) => s.trim());
    const want = (n: string) => !only || only.includes(n);

    const steps: Step[] = [];
    if (want("types")) {
      steps.push({ name: "types (scripts)", run: tool("tsc", ["--noEmit", "-p", "tsconfig.json"]) });
      steps.push({ name: "types (tools)", run: tool("tsc", ["--noEmit", "-p", "tools/tsconfig.json"]) });
    }
    if (want("unit")) {
      steps.push({
        name: "unit tests (tools)",
        run: async () =>
          (await run(process.execPath, ["--test", "--test-reporter=dot", "tools/test/**/*.test.ts"])) === 0,
      });
    }
    if (want("lint")) steps.push({ name: "eslint", run: tool("eslint", [".", ...(fix ? ["--fix"] : [])]) });
    if (want("format")) {
      steps.push({
        name: "prettier",
        run: tool("prettier", [fix ? "--write" : "--check", "--log-level", "warn", "."]),
      });
    }
    if (want("manifest")) {
      steps.push({
        name: "manifest",
        run: async () => {
          await loadConfig(); // validates addon.config.json
          const problems = validateManifests(await readManifests());
          for (const p of problems) log.error(p);
          const outOfSync = await syncAll(!fix);
          if (outOfSync.length) {
            if (fix) log.info(`Synced ${outOfSync.join(", ")}`);
            else log.error(`Out of sync with package.json/addon.config.json: ${outOfSync.join(", ")} (run sync)`);
          }
          return problems.length === 0 && (fix || outOfSync.length === 0);
        },
      });
    }

    const failed: string[] = [];
    for (const step of steps) {
      log.step(step.name);
      let ok = false;
      try {
        ok = await step.run();
      } catch (err) {
        log.error(err instanceof Error ? err.message : String(err));
      }
      if (!ok) failed.push(step.name);
    }
    if (failed.length) {
      log.error(`Failed: ${failed.join(", ")}`);
      return 1;
    }
    log.success("All checks passed");
    return 0;
  },
});

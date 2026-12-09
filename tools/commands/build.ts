import { relative } from "node:path";
import { build, type BuildMode } from "../lib/build.ts";
import { defineCommand } from "../lib/command.ts";
import { loadConfig } from "../lib/config.ts";
import { log, UserError } from "../lib/log.ts";
import { paths } from "../lib/paths.ts";

export function parseMode(value: unknown): BuildMode {
  const v = (value ?? "development") as string;
  if (v === "dev" || v === "development") return "development";
  if (v === "prod" || v === "production") return "production";
  throw new UserError(`--mode must be "dev" or "prod" (got "${v}")`);
}

export default defineCommand({
  name: "build",
  summary: "Bundle scripts and assemble packs into dist/packs",
  description:
    "Bundles src/main.ts with esbuild and assembles the behavior/resource packs into dist/packs.\n" +
    "Development builds include source maps; production builds do not.",
  options: {
    mode: { type: "string", short: "m", value: "<dev|prod>", default: "dev", description: "Build mode" },
    tests: { type: "boolean", description: "Also build the GameTest pack (<name>_TEST)" },
  },
  examples: ["npm run build", "npm run build -- --mode prod"],
  async run({ values }) {
    const config = await loadConfig();
    const mode = parseMode(values["mode"]);
    const started = performance.now();
    const out = await build(config, { mode, tests: Boolean(values["tests"]) });
    for (const dir of [out.bp, out.rp, out.test]) if (dir) log.dim(`  ${relative(paths.root, dir)}`);
    log.success(`Built (${mode}) in ${Math.round(performance.now() - started)}ms`);
  },
});

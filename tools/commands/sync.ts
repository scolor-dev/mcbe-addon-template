import { relative } from "node:path";
import { defineCommand } from "../lib/command.ts";
import { loadConfig, readPackageVersion } from "../lib/config.ts";
import { log } from "../lib/log.ts";
import { diffManifests, readManifests, syncManifests, writeManifests } from "../lib/manifest.ts";
import { paths } from "../lib/paths.ts";
import { runHint } from "../lib/pm.ts";

/** Returns the manifest files that are out of sync (and rewrites them unless `checkOnly`). */
export async function syncAll(checkOnly: boolean): Promise<string[]> {
  const [config, version, current] = await Promise.all([loadConfig(), readPackageVersion(), readManifests()]);
  const next = syncManifests(current, config, version);
  const changed = diffManifests(current, next);
  if (!checkOnly && changed.length) await writeManifests(next);
  return changed.map((p) => relative(paths.root, p));
}

export default defineCommand({
  name: "sync",
  summary: "Sync manifest versions from package.json / addon.config.json / installed APIs",
  description:
    "Writes into every manifest.json (BP, RP, test pack):\n" +
    '  - header.version / modules[].version        ← package.json "version"\n' +
    '  - header.min_engine_version                 ← addon.config.json "minecraftVersion"\n' +
    "  - @minecraft/* dependency versions          ← installed npm packages\n" +
    "  - BP → RP and TEST → BP pack dependencies\n" +
    "Runs automatically on `npm version`.",
  options: {
    check: { type: "boolean", description: "Only report differences; exit 1 if out of sync" },
  },
  examples: ["npm run sync", "node tools/cli.ts sync --check"],
  async run({ values }) {
    const checkOnly = Boolean(values["check"]);
    const changed = await syncAll(checkOnly);
    if (!changed.length) {
      log.success("Manifests are in sync");
      return 0;
    }
    if (checkOnly) {
      log.error(`Manifests out of sync: ${changed.join(", ")}. Run \`${runHint("sync")}\`.`);
      return 1;
    }
    log.success(`Updated ${changed.join(", ")}`);
    return 0;
  },
});

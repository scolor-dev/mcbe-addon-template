import { appendFile, readFile, writeFile } from "node:fs/promises";
import { fetchLatestBdsVersions } from "../lib/bds.ts";
import { defineCommand } from "../lib/command.ts";
import { type AddonConfig } from "../lib/config.ts";
import { run } from "../lib/exec.ts";
import { readJson, writeJson } from "../lib/fsx.ts";
import { log } from "../lib/log.ts";
import { paths } from "../lib/paths.ts";
import { detectPackageManager, pmCommand } from "../lib/pm.ts";
import { syncAll } from "./sync.ts";

interface Packument {
  "dist-tags": Record<string, string>;
  versions: Record<string, unknown>;
}

async function packument(name: string): Promise<Packument> {
  const res = await fetch(`https://registry.npmjs.org/${name.replace("/", "%2f")}`, {
    headers: { accept: "application/vnd.npm.install-v1+json" },
  });
  if (!res.ok) throw new Error(`npm registry returned ${res.status} for ${name}`);
  return (await res.json()) as Packument;
}

export const cmpSemver = (a: string, b: string): number => {
  const pa = a.split(/[.-]/).map((x) => Number(x) || 0);
  const pb = b.split(/[.-]/).map((x) => Number(x) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
};

/**
 * Picks the npm version of each @minecraft package matching a game version.
 * Stable APIs use the `latest` tag; beta-only packages (server-gametest) use
 * `<x>-beta.<gameVersion>-stable`, which is the beta that ships with that game release.
 */
/** The newest `<x>-beta.<gameVersion>-stable` build, i.e. the beta API shipped with that game release. */
export function pickGametestVersion(versions: string[], gameVersion: string): string | undefined {
  const suffix = `-beta.${gameVersion}-stable`;
  return versions
    .filter((v) => v.endsWith(suffix))
    .sort(cmpSemver)
    .pop();
}

/** Rewrites version fields in addon.config.json text, keeping the rest of the formatting intact. */
export function patchConfigText(text: string, gameVersion: string, bdsVersion: string): string {
  return text
    .replace(/("minecraftVersion"\s*:\s*")[^"]*(")/, `$1${gameVersion}$2`)
    .replace(/("bds"\s*:\s*\{[^}]*?"version"\s*:\s*")[^"]*(")/s, `$1${bdsVersion}$2`);
}

export async function resolveApiVersions(gameVersion: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const latest = async (name: string) => (await packument(name))["dist-tags"]["latest"]!;

  for (const name of ["@minecraft/server", "@minecraft/server-ui", "@minecraft/common"]) out[name] = await latest(name);

  const gt = await packument("@minecraft/server-gametest");
  const gtMatch = pickGametestVersion(Object.keys(gt.versions), gameVersion);
  if (gtMatch) out["@minecraft/server-gametest"] = gtMatch;
  else log.warn(`No @minecraft/server-gametest build for ${gameVersion} yet; keeping the current one.`);

  const vd = await packument("@minecraft/vanilla-data");
  out["@minecraft/vanilla-data"] = vd.versions[gameVersion] ? gameVersion : vd["dist-tags"]["latest"]!;
  return out;
}

export default defineCommand({
  name: "upgrade",
  summary: "Update to the latest Minecraft release (APIs, min_engine_version, BDS)",
  description:
    "Looks up the latest stable Bedrock Dedicated Server and updates, in one go:\n" +
    "  - addon.config.json   minecraftVersion, bds.version\n" +
    "  - package.json        @minecraft/server, server-ui, common, server-gametest, vanilla-data\n" +
    "  - manifests           (via sync)\n" +
    "then reinstalls dependencies. Used by the scheduled `upgrade` GitHub workflow.",
  options: {
    "dry-run": { type: "boolean", description: "Show what would change without writing anything" },
    "no-install": { type: "boolean", description: "Skip the package manager install step" },
  },
  examples: ["npm run upgrade", "npm run upgrade -- --dry-run"],
  async run({ values }) {
    const dryRun = Boolean(values["dry-run"]);
    const config = await readJson<AddonConfig>(paths.config);
    const pkg = await readJson<{ devDependencies: Record<string, string>; dependencies?: Record<string, string> }>(
      paths.packageJson,
    );

    log.step("Checking latest versions");
    const { stable: bdsVersion } = await fetchLatestBdsVersions();
    const gameVersion = bdsVersion.split(".").slice(0, 3).join(".");
    const apis = await resolveApiVersions(gameVersion);

    const changes: [string, string, string][] = [];
    if (config.bds.version !== bdsVersion) changes.push(["bds.version", config.bds.version, bdsVersion]);
    if (config.minecraftVersion !== gameVersion)
      changes.push(["minecraftVersion", config.minecraftVersion, gameVersion]);
    for (const [name, version] of Object.entries(apis)) {
      const deps = pkg.dependencies?.[name] !== undefined ? pkg.dependencies : pkg.devDependencies;
      if (deps[name] !== undefined && deps[name] !== version) changes.push([name, deps[name], version]);
    }

    if (!changes.length) {
      log.success(`Already up to date (Minecraft ${gameVersion}, BDS ${bdsVersion})`);
      await setOutput(false, gameVersion, bdsVersion);
      return 0;
    }
    const width = Math.max(...changes.map(([n]) => n.length));
    for (const [name, from, to] of changes) console.log(`  ${name.padEnd(width)}  ${from} → ${to}`);
    if (dryRun) return 0;

    // addon.config.json — patch textually to keep the user's formatting and comments-free layout.
    await writeFile(paths.config, patchConfigText(await readFile(paths.config, "utf8"), gameVersion, bdsVersion));

    for (const [name, version] of Object.entries(apis)) {
      for (const deps of [pkg.dependencies, pkg.devDependencies]) if (deps?.[name] !== undefined) deps[name] = version;
    }
    await writeJson(paths.packageJson, pkg);

    if (!values["no-install"]) {
      const pm = detectPackageManager();
      log.step(`${pm} install`);
      // CI defaults pnpm to --frozen-lockfile; here the lockfile is supposed to change.
      const code = await run(pmCommand(pm), pm === "pnpm" ? ["install", "--no-frozen-lockfile"] : ["install"]);
      if (code !== 0) return code;
    }
    const synced = await syncAll(false);
    if (synced.length) log.info(`Synced ${synced.join(", ")}`);
    log.success(`Upgraded to Minecraft ${gameVersion} (BDS ${bdsVersion})`);
    await setOutput(true, gameVersion, bdsVersion);
    return 0;
  },
});

/** Exposes results to GitHub Actions (`steps.<id>.outputs.*`). */
async function setOutput(changed: boolean, game: string, bds: string): Promise<void> {
  const file = process.env["GITHUB_OUTPUT"];
  if (!file) return;
  await appendFile(file, `changed=${changed}\nminecraft=${game}\nbds=${bds}\n`);
}

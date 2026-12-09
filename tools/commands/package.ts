import { readdir, readFile, rm, mkdir, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { zipSync, type Zippable } from "fflate";
import { build, packOutputDirs } from "../lib/build.ts";
import { defineCommand } from "../lib/command.ts";
import { loadConfig, packDirName, readPackageVersion } from "../lib/config.ts";
import { log } from "../lib/log.ts";
import { paths } from "../lib/paths.ts";

async function collect(dir: string, prefix = ""): Promise<Zippable> {
  const out: Zippable = {};
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  for (const e of entries) {
    if (!e.isFile()) continue;
    const abs = join(e.parentPath, e.name);
    const rel = relative(dir, abs).split("\\").join("/");
    if (rel.endsWith(".map")) continue;
    out[prefix + rel] = await readFile(abs);
  }
  return out;
}

export default defineCommand({
  name: "package",
  summary: "Create .mcpack / .mcaddon files in dist/release",
  description:
    "Builds in production mode and writes:\n" +
    "  dist/release/<name>-<version>.mcaddon     (BP + RP, double-click to import)\n" +
    "  dist/release/<name>_BP-<version>.mcpack\n" +
    "  dist/release/<name>_RP-<version>.mcpack",
  options: {
    "no-build": { type: "boolean", description: "Package the existing dist/packs without rebuilding" },
  },
  examples: ["npm run package"],
  async run({ values }) {
    const config = await loadConfig();
    const version = await readPackageVersion();
    const dirs = values["no-build"]
      ? packOutputDirs(config)
      : await build(config, { mode: "production", tests: false });

    await rm(paths.distRelease, { recursive: true, force: true });
    await mkdir(paths.distRelease, { recursive: true });

    const bpName = packDirName.bp(config);
    const rpName = packDirName.rp(config);
    const opts = { level: 9 } as const;
    const files: Record<string, Uint8Array> = {
      [`${config.name}-${version}.mcaddon`]: zipSync(
        { ...(await collect(dirs.bp, `${bpName}/`)), ...(await collect(dirs.rp, `${rpName}/`)) },
        opts,
      ),
      [`${bpName}-${version}.mcpack`]: zipSync(await collect(dirs.bp), opts),
      [`${rpName}-${version}.mcpack`]: zipSync(await collect(dirs.rp), opts),
    };
    for (const [name, data] of Object.entries(files)) {
      await writeFile(join(paths.distRelease, name), data);
      log.dim(`  dist/release/${name}  (${(data.length / 1024).toFixed(1)} KiB)`);
    }
    log.success("Packaged");
  },
});

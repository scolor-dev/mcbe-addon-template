import { existsSync } from "node:fs";
import { readJson } from "./fsx.ts";
import { UserError } from "./log.ts";
import { paths } from "./paths.ts";

export interface AddonConfig {
  /** Folder/file base name. Packs are deployed as `<name>_BP` / `<name>_RP`. */
  name: string;
  /** Human readable name shown in-game (manifest header.name is derived from it at setup). */
  displayName: string;
  /** Namespace for custom commands, items, structures… (`<namespace>:foo`). */
  namespace: string;
  /** Target game version, written to manifest `min_engine_version`. Updated by `upgrade`. */
  minecraftVersion: string;
  build: {
    minify: boolean;
  };
  bds: {
    /** Full BDS version (e.g. 1.26.70.3) used for tests and `bds start`. Updated by `upgrade`. */
    version: string;
    /** Extra server.properties for `bds start` (local play). */
    serverProperties: Record<string, string | number | boolean>;
  };
  test: {
    /** Max seconds to wait for "Server started." */
    startupTimeoutSec: number;
    /** Seconds the smoke test keeps the server running after startup to catch runtime errors. */
    smokeSettleSec: number;
    /** Max seconds for the whole GameTest run. */
    gametestTimeoutSec: number;
    /** Regexes for log lines that are known to be harmless (they won't fail the smoke test). */
    ignoreLogPatterns: string[];
  };
}

let cached: AddonConfig | undefined;

/** Returns human readable problems with a raw addon.config.json object (empty = valid). */
export function validateConfig(c: {
  name?: string;
  namespace?: string;
  minecraftVersion?: string;
  bds?: { version?: string };
}): string[] {
  const problems: string[] = [];
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(c.name ?? "")) problems.push("name must match /^[a-z0-9][a-z0-9_-]*$/");
  if (!/^[a-z][a-z0-9_]*$/.test(c.namespace ?? "")) problems.push("namespace must match /^[a-z][a-z0-9_]*$/");
  if (c.namespace === "minecraft") problems.push('namespace must not be "minecraft"');
  if (!/^\d+\.\d+\.\d+$/.test(c.minecraftVersion ?? "")) problems.push("minecraftVersion must look like 1.26.70");
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(c.bds?.version ?? "")) problems.push("bds.version must look like 1.26.70.3");
  return problems;
}

export async function loadConfig(): Promise<AddonConfig> {
  if (cached) return cached;
  if (!existsSync(paths.config)) throw new UserError(`addon.config.json not found at ${paths.config}`);
  type Raw = Omit<AddonConfig, "build" | "bds" | "test"> & {
    build?: Partial<AddonConfig["build"]>;
    bds: Partial<AddonConfig["bds"]>;
    test?: Partial<AddonConfig["test"]>;
  };
  const c = await readJson<Raw>(paths.config);

  const problems = validateConfig(c);
  if (problems.length) throw new UserError(`Invalid addon.config.json:\n  - ${problems.join("\n  - ")}`);

  cached = {
    ...c,
    build: { minify: false, ...c.build },
    bds: { version: c.bds.version!, serverProperties: c.bds.serverProperties ?? {} },
    test: {
      startupTimeoutSec: 180,
      smokeSettleSec: 10,
      gametestTimeoutSec: 300,
      ignoreLogPatterns: [],
      ...c.test,
    },
  };
  return cached;
}

export async function readPackageVersion(): Promise<string> {
  const pkg = await readJson<{ version: string }>(paths.packageJson);
  return pkg.version;
}

/** Loads `.env` (if present) into process.env without overriding real environment variables. */
export function loadEnvFile(): void {
  if (!existsSync(paths.env)) return;
  try {
    process.loadEnvFile(paths.env);
  } catch {
    // ignore malformed .env; doctor will report it
  }
}

export const packDirName = {
  bp: (c: AddonConfig) => `${c.name}_BP`,
  rp: (c: AddonConfig) => `${c.name}_RP`,
  test: (c: AddonConfig) => `${c.name}_TEST`,
};

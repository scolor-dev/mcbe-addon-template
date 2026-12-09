import { existsSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { createRequire } from "node:module";
import { type AddonConfig } from "./config.ts";
import { readJson, writeJson } from "./fsx.ts";
import { manifestPaths, paths } from "./paths.ts";

export type Version = string | [number, number, number];

export interface Manifest {
  format_version: number;
  header: {
    name: string;
    description: string;
    uuid: string;
    version: Version;
    min_engine_version: Version;
    [k: string]: unknown;
  };
  modules: { type: string; uuid: string; version: Version; language?: string; entry?: string; [k: string]: unknown }[];
  dependencies?: ({ uuid: string; version: Version } | { module_name: string; version: string })[];
  [k: string]: unknown;
}

export type PackKind = keyof typeof manifestPaths;
export type Manifests = Record<PackKind, Manifest>;

/** Script modules provided natively by the game. They are never bundled. */
export const NATIVE_MODULES = [
  "@minecraft/server",
  "@minecraft/server-ui",
  "@minecraft/server-gametest",
  "@minecraft/server-admin",
  "@minecraft/server-net",
  "@minecraft/server-editor",
  "@minecraft/server-graphics",
  "@minecraft/debug-utilities",
  "@minecraft/common",
] as const;

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function readManifests(): Promise<Manifests> {
  return {
    bp: await readJson<Manifest>(manifestPaths.bp),
    rp: await readJson<Manifest>(manifestPaths.rp),
    test: await readJson<Manifest>(manifestPaths.test),
  };
}

export async function writeManifests(m: Manifests): Promise<void> {
  for (const kind of Object.keys(manifestPaths) as PackKind[]) {
    await writeJson(manifestPaths[kind], m[kind]);
  }
}

/**
 * npm version → manifest dependency version.
 *   2.12.0                       → 2.12.0
 *   2.13.0-beta.1.26.70-stable   → 2.13.0-beta
 *   1.0.0-rc.1.27.0-preview.20   → 1.0.0-rc
 */
export function toManifestModuleVersion(npmVersion: string): string {
  const m = /^(\d+\.\d+\.\d+)(?:-(beta|rc|alpha|internal))?/.exec(npmVersion);
  if (!m) throw new Error(`Unrecognised @minecraft package version: ${npmVersion}`);
  return m[2] ? `${m[1]}-${m[2]}` : m[1]!;
}

const require = createRequire(paths.packageJson);

export function installedVersion(pkg: string): string | undefined {
  try {
    return (require(`${pkg}/package.json`) as { version: string }).version;
  } catch {
    return undefined;
  }
}

function versionFor(format: number, semver: string): Version {
  if (format >= 3) return semver;
  const [a, b, c] = semver.split(/[.-]/).map(Number);
  return [a ?? 0, b ?? 0, c ?? 0];
}

/**
 * Derives the manifests from package.json version, addon.config.json and installed npm packages.
 * Pure: returns new objects, does not write.
 */
export function syncManifests(src: Manifests, config: AddonConfig, packageVersion: string): Manifests {
  const m = structuredClone(src);

  for (const kind of Object.keys(m) as PackKind[]) {
    const man = m[kind];
    const v = versionFor(man.format_version, packageVersion);
    man.header.version = v;
    // format_version 3 takes strings ("1.26.70"), 2 takes arrays ([1, 26, 70]).
    man.header.min_engine_version = versionFor(man.format_version, config.minecraftVersion);
    for (const mod of man.modules) mod.version = v;

    for (const dep of man.dependencies ?? []) {
      if ("module_name" in dep) {
        const installed = installedVersion(dep.module_name);
        if (installed) dep.version = toManifestModuleVersion(installed);
      }
    }
  }

  // Pack-to-pack dependencies: BP → RP, TEST → BP.
  const link = (from: Manifest, to: Manifest) => {
    const deps = (from.dependencies ??= []);
    const v = versionFor(from.format_version, packageVersion);
    const existing = deps.find((d) => "uuid" in d && d.uuid === to.header.uuid);
    if (existing) existing.version = v;
    else deps.unshift({ uuid: to.header.uuid, version: v });
  };
  link(m.bp, m.rp);
  link(m.test, m.bp);
  return m;
}

export function diffManifests(a: Manifests, b: Manifests): string[] {
  const diffs: string[] = [];
  for (const kind of Object.keys(a) as PackKind[]) {
    if (!isDeepStrictEqual(a[kind], b[kind])) diffs.push(manifestPaths[kind]);
  }
  return diffs;
}

/** Structural validation. Returns a list of human readable problems. */
export function validateManifests(m: Manifests): string[] {
  const problems: string[] = [];
  const seen = new Map<string, string>();
  const checkUuid = (uuid: unknown, where: string) => {
    if (typeof uuid !== "string" || !UUID_RE.test(uuid)) {
      problems.push(`${where}: invalid uuid "${String(uuid)}"`);
      return;
    }
    const prev = seen.get(uuid.toLowerCase());
    if (prev) problems.push(`${where}: uuid ${uuid} is also used by ${prev}`);
    seen.set(uuid.toLowerCase(), where);
  };

  const expectedModule: Record<PackKind, string[]> = {
    bp: ["data", "script"],
    rp: ["resources"],
    test: ["data", "script"],
  };

  for (const kind of Object.keys(m) as PackKind[]) {
    const man = m[kind];
    const at = `${kind.toUpperCase()} manifest`;
    if (man.format_version !== 2 && man.format_version !== 3) problems.push(`${at}: format_version must be 2 or 3`);
    if (!man.header?.name) problems.push(`${at}: header.name is empty`);
    checkUuid(man.header?.uuid, `${at} header`);
    if (!Array.isArray(man.modules) || man.modules.length === 0) problems.push(`${at}: modules is empty`);
    for (const [i, mod] of (man.modules ?? []).entries()) {
      checkUuid(mod.uuid, `${at} modules[${i}]`);
      if (!expectedModule[kind].includes(mod.type)) {
        problems.push(
          `${at} modules[${i}]: unexpected type "${mod.type}" (expected ${expectedModule[kind].join(" | ")})`,
        );
      }
      if (mod.type === "script") {
        if (mod.language !== "javascript") problems.push(`${at} modules[${i}]: language must be "javascript"`);
        if (mod.entry !== "scripts/main.js") problems.push(`${at} modules[${i}]: entry must be "scripts/main.js"`);
      }
    }
    for (const dep of man.dependencies ?? []) {
      if ("module_name" in dep && !(NATIVE_MODULES as readonly string[]).includes(dep.module_name)) {
        problems.push(`${at}: unknown script module dependency "${dep.module_name}"`);
      }
    }
  }

  // Production packs must not depend on beta/preview APIs: they would require players to enable
  // experiments. Only the test pack may.
  for (const kind of ["bp", "rp"] as const) {
    for (const dep of m[kind].dependencies ?? []) {
      if ("module_name" in dep && /-(beta|rc|alpha|internal)$/.test(dep.version)) {
        problems.push(
          `${kind.toUpperCase()} manifest: "${dep.module_name}@${dep.version}" is not a stable API. ` +
            "Keep beta APIs in the test pack only.",
        );
      }
    }
  }
  return problems;
}

export function manifestsExist(): boolean {
  return Object.values(manifestPaths).every((p) => existsSync(p));
}

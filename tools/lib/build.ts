import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import * as esbuild from "esbuild";
import { type AddonConfig, packDirName, readPackageVersion } from "./config.ts";
import { copyDir } from "./fsx.ts";
import { UserError } from "./log.ts";
import { type Manifest, NATIVE_MODULES, readManifests } from "./manifest.ts";
import { createFilledStructure } from "./mcstructure.ts";
import { paths } from "./paths.ts";

export type BuildMode = "development" | "production";

export interface BuildOptions {
  mode: BuildMode;
  /** Also build the GameTest pack (dist/packs/<name>_TEST). */
  tests: boolean;
}

export interface BuildResult {
  bp: string;
  rp: string;
  test?: string;
}

/** Name of the empty structure every GameTest is placed into: `<namespace>_test:arena`. */
export const testStructureName = (c: AddonConfig) => `${c.namespace}_test:arena`;

export function packOutputDirs(c: AddonConfig): BuildResult {
  return {
    bp: join(paths.distPacks, packDirName.bp(c)),
    rp: join(paths.distPacks, packDirName.rp(c)),
    test: join(paths.distPacks, packDirName.test(c)),
  };
}

export async function esbuildOptions(
  c: AddonConfig,
  mode: BuildMode,
  entry: string,
  outfile: string,
): Promise<esbuild.BuildOptions> {
  const version = await readPackageVersion();
  const dev = mode === "development";
  return {
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    mainFields: ["module", "main"],
    external: [...NATIVE_MODULES],
    minify: !dev && c.build.minify,
    sourcemap: dev ? "linked" : false,
    sourcesContent: false,
    legalComments: "none",
    logLevel: "warning",
    metafile: true,
    define: {
      ADDON_NAMESPACE: JSON.stringify(c.namespace),
      ADDON_VERSION: JSON.stringify(version),
      ADDON_DEV: JSON.stringify(dev),
    },
  };
}

/** Fails when the bundle imports a native module the manifest does not declare. */
export function assertDeclaredModules(meta: esbuild.Metafile, manifest: Manifest, label: string): void {
  const declared = new Set((manifest.dependencies ?? []).flatMap((d) => ("module_name" in d ? [d.module_name] : [])));
  const used = new Set<string>();
  for (const input of Object.values(meta.inputs)) {
    for (const imp of input.imports) if (imp.external) used.add(imp.path);
  }
  const missing = [...used].filter((m) => !declared.has(m));
  if (missing.length) {
    throw new UserError(
      `${label} imports ${missing.join(", ")} but its manifest.json does not list ` +
        `${missing.length > 1 ? "them" : "it"} in "dependencies".`,
    );
  }
}

async function bundle(
  c: AddonConfig,
  mode: BuildMode,
  entry: string,
  outDir: string,
  manifest: Manifest,
  label: string,
) {
  const outfile = join(outDir, "scripts", "main.js");
  const result = await esbuild.build(await esbuildOptions(c, mode, entry, outfile));
  assertDeclaredModules(result.metafile!, manifest, label);
}

export async function build(c: AddonConfig, opts: BuildOptions): Promise<BuildResult> {
  const out = packOutputDirs(c);
  const manifests = await readManifests();

  await rm(paths.distPacks, { recursive: true, force: true });
  await mkdir(paths.distPacks, { recursive: true });

  // Behavior pack: static files + bundled scripts.
  await copyDir(paths.bpSource, out.bp);
  await rm(join(out.bp, "scripts"), { recursive: true, force: true });
  await bundle(c, opts.mode, paths.srcEntry, out.bp, manifests.bp, "src/main.ts");

  // Resource pack: static files only.
  await copyDir(paths.rpSource, out.rp);

  if (!opts.tests) return { bp: out.bp, rp: out.rp };

  // GameTest pack: test scripts + generated arena structure.
  if (!existsSync(paths.testEntry))
    throw new UserError(`Test entry not found: ${relative(paths.root, paths.testEntry)}`);
  await copyDir(paths.testPackSource, out.test!);
  await bundle(c, "development", paths.testEntry, out.test!, manifests.test, "test/gametest/index.ts");
  const [ns, name] = testStructureName(c).split(":") as [string, string];
  const structureFile = join(out.test!, "structures", ns, `${name}.mcstructure`);
  await mkdir(join(out.test!, "structures", ns), { recursive: true });
  await writeFile(structureFile, createFilledStructure([8, 8, 8]));
  return out;
}

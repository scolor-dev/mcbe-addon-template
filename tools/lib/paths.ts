import { resolve } from "node:path";

export const ROOT = resolve(import.meta.dirname, "../..");
export const r = (...segments: string[]): string => resolve(ROOT, ...segments);

export const paths = {
  root: ROOT,
  config: r("addon.config.json"),
  packageJson: r("package.json"),
  env: r(".env"),

  srcEntry: r("src/main.ts"),
  bpSource: r("packs/BP"),
  rpSource: r("packs/RP"),

  testEntry: r("test/gametest/index.ts"),
  testPackSource: r("test/pack"),

  dist: r("dist"),
  distPacks: r("dist/packs"),
  distRelease: r("dist/release"),
  distTestResults: r("dist/test-results"),

  cache: r(".cache"),
  bdsCache: r(".cache/bds"),
} as const;

export const manifestPaths = {
  bp: r("packs/BP/manifest.json"),
  rp: r("packs/RP/manifest.json"),
  test: r("test/pack/manifest.json"),
} as const;

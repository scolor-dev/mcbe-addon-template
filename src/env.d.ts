// Compile-time constants injected by esbuild (see tools/lib/build.ts).

/** addon.config.json → "namespace". */
declare const ADDON_NAMESPACE: string;
/** package.json → "version". */
declare const ADDON_VERSION: string;
/** true for `dev` / `deploy` builds, false for `--mode prod`. */
declare const ADDON_DEV: boolean;

/** The game's script runtime provides a console (output goes to the content log). */
declare const console: {
  log(...data: unknown[]): void;
  info(...data: unknown[]): void;
  warn(...data: unknown[]): void;
  error(...data: unknown[]): void;
};

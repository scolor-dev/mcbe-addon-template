import { rm } from "node:fs/promises";
import { createInterface } from "node:readline";
import { BdsServer, detectRuntime, ensureBds, installDir, prepareWorld } from "../lib/bds.ts";
import { build, type BuildResult } from "../lib/build.ts";
import { defineCommand } from "../lib/command.ts";
import { type AddonConfig, loadConfig } from "../lib/config.ts";
import { log, UserError } from "../lib/log.ts";
import { readManifests } from "../lib/manifest.ts";
import { paths } from "../lib/paths.ts";

export const DEV_LEVEL = "dev";

/**
 * Defaults for a local development server you connect to and play on.
 * Override with addon.config.json → bds.serverProperties.
 * online-mode is off because Xbox Live authentication fails inside Docker (and is not needed on a LAN);
 * do not expose such a server to the internet.
 */
const PLAY_SERVER_PROPERTIES = {
  "online-mode": false,
  "allow-list": false,
  "allow-cheats": true,
  "content-log-console-output-enabled": true,
  "server-port": 19132,
} as const;

/** Copies packs into the BDS install and boots it with an interactive console. */
export async function startDevServer(
  config: AddonConfig,
  built: BuildResult,
  opts: { fresh: boolean },
): Promise<BdsServer> {
  const runtime = detectRuntime();
  const dir = await ensureBds(config.bds.version, runtime.platform);
  const m = await readManifests();
  const props = { ...PLAY_SERVER_PROPERTIES, ...config.bds.serverProperties };
  await prepareWorld(dir, {
    levelName: DEV_LEVEL,
    fresh: opts.fresh,
    ownedPrefix: `${config.name}_`,
    packs: [
      { dir: built.bp, kind: "behavior", manifest: m.bp },
      { dir: built.rp, kind: "resource", manifest: m.rp },
    ],
    serverProperties: props,
  });
  const port = Number(props["server-port"]);
  log.step(`Starting BDS ${config.bds.version} (${runtime.kind}) on UDP ${port}`);
  if (runtime.kind === "docker")
    log.dim("  LAN discovery does not work through Docker: add the server by IP in the game.");
  const server = BdsServer.start(dir, runtime, {
    echo: true,
    publishPort: runtime.kind === "docker" ? port : undefined,
  });

  // Forward our terminal to the server console (type commands like `reload`, `op <name>`, `stop`).
  const rl = createInterface({ input: process.stdin });
  rl.on("line", (line) => server.send(line));
  const onSigint = () => void server.stop();
  process.once("SIGINT", onSigint);
  void server.exited.then(() => {
    rl.close();
    process.off("SIGINT", onSigint);
  });
  return server;
}

export default defineCommand({
  name: "bds",
  summary: "Manage the local Bedrock Dedicated Server (start / fetch / path / clean)",
  args: "[start|fetch|path|clean]",
  description:
    "  start  Build, copy packs into the server, and start it with an interactive console (default).\n" +
    "         Connect from the game to <this machine's IP>:19132. Type `stop` or press Ctrl+C to quit.\n" +
    "  fetch  Download the BDS version pinned in addon.config.json into .cache/bds.\n" +
    "  path   Print the BDS install folder.\n" +
    "  clean  Delete all downloaded servers and worlds in .cache/bds.",
  options: {
    fresh: { type: "boolean", description: `start: delete the "${DEV_LEVEL}" world first` },
  },
  examples: ["npm run bds", "npm run bds -- start --fresh", "npm run bds -- fetch"],
  async run({ values, positionals }) {
    const sub = positionals[0] ?? "start";
    const config = await loadConfig();
    const runtime = detectRuntime();
    switch (sub) {
      case "fetch":
        await ensureBds(config.bds.version, runtime.platform);
        return 0;
      case "path":
        console.log(installDir(config.bds.version, runtime.platform));
        return 0;
      case "clean":
        await rm(paths.bdsCache, { recursive: true, force: true });
        log.success("Removed .cache/bds");
        return 0;
      case "start": {
        const built = await build(config, { mode: "development", tests: false });
        const server = await startDevServer(config, built, { fresh: Boolean(values["fresh"]) });
        return (await server.exited) === 0 ? 0 : 1;
      }
      default:
        throw new UserError(`Unknown subcommand "${sub}". Use start, fetch, path or clean.`);
    }
  },
});

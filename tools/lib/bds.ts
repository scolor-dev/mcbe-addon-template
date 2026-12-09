import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { unzip } from "fflate";
import { copyDir, writeJson } from "./fsx.ts";
import { patchLevelDat } from "./level-dat.ts";
import { log, UserError } from "./log.ts";
import { type Manifest } from "./manifest.ts";
import { paths } from "./paths.ts";

// ---------------------------------------------------------------------------
// Download / install
// ---------------------------------------------------------------------------

export type BdsPlatform = "linux" | "win";

/** Official link list used by minecraft.net's download page. */
export const BDS_LINKS_API = "https://net-secondary.web.minecraft-services.net/api/v1.0/download/links";
const UA = "Mozilla/5.0 (compatible; mcbe-addon-template)";

export function bdsDownloadUrl(version: string, platform: BdsPlatform, preview = false): string {
  const dir = `bin-${platform}${preview ? "-preview" : ""}`;
  return `https://www.minecraft.net/bedrockdedicatedserver/${dir}/bedrock-server-${version}.zip`;
}

/** Latest BDS versions as published by Mojang. */
export async function fetchLatestBdsVersions(): Promise<{ stable: string; preview?: string }> {
  const res = await fetch(BDS_LINKS_API, { headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`BDS link API returned ${res.status}`);
  const body = (await res.json()) as { result: { links: { downloadType: string; downloadUrl: string }[] } };
  const find = (type: string) => {
    const url = body.result.links.find((l) => l.downloadType === type)?.downloadUrl;
    return url ? /bedrock-server-([\d.]+)\.zip$/.exec(url)?.[1] : undefined;
  };
  const stable = find("serverBedrockLinux");
  if (!stable) throw new Error("Could not find the Linux BDS link in the API response");
  return { stable, preview: find("serverBedrockPreviewLinux") };
}

/** Which BDS build runs on this machine, and how. */
export type BdsRuntime = { kind: "native"; platform: BdsPlatform } | { kind: "docker"; platform: "linux" };

export function detectRuntime(): BdsRuntime {
  const forced = process.env["BDS_RUNTIME"];
  if (forced === "docker") return { kind: "docker", platform: "linux" };
  if (process.platform === "win32") return { kind: "native", platform: "win" };
  if (process.platform === "linux" && process.arch === "x64" && forced !== "docker") {
    return { kind: "native", platform: "linux" };
  }
  // macOS, Linux on ARM, …: BDS only ships for x86_64 Windows/Linux, so use Docker.
  return { kind: "docker", platform: "linux" };
}

export const installDir = (version: string, platform: BdsPlatform) => join(paths.bdsCache, `${version}-${platform}`);

export async function ensureBds(version: string, platform: BdsPlatform): Promise<string> {
  const dir = installDir(version, platform);
  const marker = join(dir, ".installed");
  if (existsSync(marker)) return dir;

  const url = process.env["BDS_DOWNLOAD_URL"] ?? bdsDownloadUrl(version, platform);
  log.step(`Downloading BDS ${version} (${platform})`);
  log.dim(`  ${url}`);
  log.dim("  By downloading BDS you agree to the Minecraft EULA and Privacy Policy.");
  const res = await fetch(url, { headers: { "user-agent": UA } });
  if (!res.ok) {
    throw new UserError(
      `Failed to download BDS (${res.status}). If Mojang changed the URL, set BDS_DOWNLOAD_URL.\n  ${url}`,
    );
  }
  const zip = new Uint8Array(await res.arrayBuffer());

  log.step("Extracting BDS");
  await rm(dir, { recursive: true, force: true });
  const files = await new Promise<Record<string, Uint8Array>>((resolve, reject) =>
    unzip(zip, (err, data) => (err ? reject(err) : resolve(data))),
  );
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith("/")) continue;
    const target = join(dir, name);
    if (!target.startsWith(dir)) throw new Error(`Refusing to extract outside target: ${name}`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data);
  }
  if (platform === "linux") await chmod(join(dir, "bedrock_server"), 0o755);
  // Keep a pristine copy so every run starts from Mojang's defaults.
  await copyFile(join(dir, "server.properties"), join(dir, "server.properties.default"));
  await writeFile(marker, `${version}\n`);
  log.success(`BDS ${version} installed at ${dir}`);
  return dir;
}

// ---------------------------------------------------------------------------
// World / pack preparation
// ---------------------------------------------------------------------------

export interface WorldPack {
  dir: string;
  kind: "behavior" | "resource";
  manifest: Manifest;
}

export interface PrepareOptions {
  levelName: string;
  /** Delete the world first. */
  fresh: boolean;
  packs: WorldPack[];
  /** Folder-name prefix of packs owned by this project (stale ones are removed). */
  ownedPrefix: string;
  serverProperties: Record<string, string | number | boolean>;
}

async function writeServerProperties(dir: string, overrides: PrepareOptions["serverProperties"]) {
  const base = await readFile(join(dir, "server.properties.default"), "utf8");
  const lines = base.split(/\r?\n/);
  const pending = new Map(Object.entries(overrides).map(([k, v]) => [k, String(v)]));
  const out = lines.map((line) => {
    const m = /^([a-z0-9-]+)=/.exec(line);
    if (m && pending.has(m[1]!)) {
      const v = pending.get(m[1]!)!;
      pending.delete(m[1]!);
      return `${m[1]}=${v}`;
    }
    return line;
  });
  for (const [k, v] of pending) out.push(`${k}=${v}`);
  await writeFile(join(dir, "server.properties"), out.join("\n"));
}

export async function prepareWorld(bdsDir: string, opts: PrepareOptions): Promise<string> {
  await writeServerProperties(bdsDir, { "level-name": opts.levelName, ...opts.serverProperties });

  for (const kind of ["behavior", "resource"] as const) {
    const root = join(bdsDir, `${kind}_packs`);
    for (const entry of await readdir(root)) {
      if (entry.startsWith(opts.ownedPrefix)) await rm(join(root, entry), { recursive: true, force: true });
    }
  }
  for (const p of opts.packs) {
    const name = p.dir.split(/[\\/]/).pop()!;
    await copyDir(p.dir, join(bdsDir, `${p.kind}_packs`, name));
  }

  const world = join(bdsDir, "worlds", opts.levelName);
  if (opts.fresh) await rm(world, { recursive: true, force: true });
  await mkdir(world, { recursive: true });
  for (const kind of ["behavior", "resource"] as const) {
    await writeJson(
      join(world, `world_${kind}_packs.json`),
      opts.packs
        .filter((p) => p.kind === kind)
        .map((p) => ({ pack_id: p.manifest.header.uuid, version: p.manifest.header.version })),
    );
  }
  return world;
}

/** Enables experiments (e.g. "gametest" = Beta APIs). The world must already exist. */
export async function enableExperiments(world: string, experiments: string[]): Promise<void> {
  await patchLevelDat(join(world, "level.dat"), { experiments });
}

// ---------------------------------------------------------------------------
// Process
// ---------------------------------------------------------------------------

export const DOCKER_IMAGE = "ubuntu:24.04";

export interface BdsLine {
  raw: string;
  level?: "INFO" | "WARN" | "ERROR";
  message: string;
}

const LINE_RE = /^\[[\d-]+ [\d:]+(?::\d+)? (INFO|WARN|ERROR)\] (.*)$/;

export function parseLine(raw: string): BdsLine {
  const m = LINE_RE.exec(raw);
  return m ? { raw, level: m[1] as BdsLine["level"], message: m[2]! } : { raw, message: raw };
}

export interface StartOptions {
  /** Forward server output to this process's stdout. */
  echo?: boolean;
  /** Publish the game port (docker only; used by `bds start`). */
  publishPort?: number;
}

export class BdsServer {
  private child: ChildProcess;
  private listeners = new Set<(line: BdsLine) => void>();
  readonly lines: BdsLine[] = [];
  readonly exited: Promise<number>;
  private containerName?: string;

  private constructor(child: ChildProcess, containerName: string | undefined, echo: boolean) {
    this.child = child;
    this.containerName = containerName;
    const onLine = (raw: string) => {
      if (!raw.trim()) return;
      const line = parseLine(raw);
      this.lines.push(line);
      if (echo) console.log(raw);
      for (const l of this.listeners) l(line);
    };
    createInterface({ input: child.stdout! }).on("line", onLine);
    createInterface({ input: child.stderr! }).on("line", onLine);
    this.exited = new Promise((resolve) => child.on("exit", (code) => resolve(code ?? 1)));
  }

  static start(dir: string, runtime: BdsRuntime, opts: StartOptions = {}): BdsServer {
    if (runtime.kind === "docker") {
      const name = `mcbe-bds-${process.pid}-${Date.now()}`;
      const args = [
        "run",
        "--rm",
        "-i",
        "--name",
        name,
        "--platform",
        "linux/amd64",
        "-v",
        `${dir}:/bds`,
        "-w",
        "/bds",
      ];
      if (opts.publishPort) args.push("-p", `${opts.publishPort}:${opts.publishPort}/udp`);
      args.push(DOCKER_IMAGE, "sh", "-c", "LD_LIBRARY_PATH=. exec ./bedrock_server");
      const child = spawn("docker", args, { stdio: ["pipe", "pipe", "pipe"] });
      return new BdsServer(child, name, opts.echo ?? false);
    }
    const exe = runtime.platform === "win" ? join(dir, "bedrock_server.exe") : join(dir, "bedrock_server");
    const child = spawn(exe, [], {
      cwd: dir,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, LD_LIBRARY_PATH: dir },
    });
    return new BdsServer(child, undefined, opts.echo ?? false);
  }

  onLine(fn: (line: BdsLine) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  send(command: string): void {
    this.child.stdin?.write(`${command}\n`);
  }

  /** Resolves with the first line matching `re`; rejects on timeout or exit. */
  waitFor(re: RegExp, timeoutMs: number): Promise<BdsLine> {
    const hit = this.lines.find((l) => re.test(l.raw));
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        reject(new Error(`Timed out after ${timeoutMs / 1000}s waiting for ${re}`));
      }, timeoutMs);
      const off = this.onLine((l) => {
        if (!re.test(l.raw)) return;
        clearTimeout(timer);
        off();
        resolve(l);
      });
      void this.exited.then((code) => {
        clearTimeout(timer);
        off();
        reject(new Error(`BDS exited (code ${code}) before ${re} appeared`));
      });
    });
  }

  /** Graceful stop, then force kill after `timeoutMs`. */
  async stop(timeoutMs = 30_000): Promise<number> {
    if (this.child.exitCode !== null) return this.child.exitCode;
    this.send("stop");
    const timer = setTimeout(() => this.kill(), timeoutMs);
    const code = await this.exited;
    clearTimeout(timer);
    return code;
  }

  kill(): void {
    if (this.containerName) spawnSync("docker", ["kill", this.containerName], { stdio: "ignore" });
    this.child.kill("SIGKILL");
  }
}

export const STARTED_RE = /\bServer started\./;

/** Lines that indicate a broken add-on. */
export function isProblemLine(line: BdsLine): boolean {
  if (line.level === "ERROR") return true;
  return /Configured pack .* was not found|\[(Packs|Json|Molang|Blocks|Item|Recipes|Entity)\].*(error|invalid|failed)/i.test(
    line.message,
  );
}

/** Default overrides for automated runs. */
export const TEST_SERVER_PROPERTIES = {
  "online-mode": false,
  "allow-list": false,
  "allow-cheats": true,
  "level-type": "FLAT",
  "content-log-console-output-enabled": true,
  "content-log-level": "info",
  "enable-lan-visibility": false,
  "emit-server-telemetry": false,
  "server-port": 19132,
} as const;

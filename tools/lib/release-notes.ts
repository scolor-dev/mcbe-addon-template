import { capture } from "./exec.ts";

export interface Commit {
  hash: string;
  subject: string;
}

export interface ReleaseNotesInput {
  tag: string;
  previousTag?: string;
  commits: Commit[];
  /** e.g. https://github.com/owner/repo — enables commit/compare links. */
  repoUrl?: string;
  /** File name of the .mcaddon attached to the release. */
  mcaddon?: string;
}

const SECTIONS = [
  { title: "⚠️ Breaking changes", match: (c: ParsedCommit) => c.breaking },
  { title: "✨ Features", match: (c: ParsedCommit) => c.type === "feat" },
  { title: "🐛 Bug fixes", match: (c: ParsedCommit) => c.type === "fix" },
  { title: "⚡ Performance", match: (c: ParsedCommit) => c.type === "perf" },
  { title: "Other changes", match: () => true },
] as const;

interface ParsedCommit extends Commit {
  type?: string;
  scope?: string;
  breaking: boolean;
  description: string;
}

/** Parses Conventional Commit subjects (`feat(scope)!: text`); anything else is kept verbatim. */
export function parseCommit(c: Commit): ParsedCommit {
  const m = /^(\w+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/.exec(c.subject);
  if (!m) return { ...c, breaking: false, description: c.subject };
  return { ...c, type: m[1]!.toLowerCase(), scope: m[2], breaking: Boolean(m[3]), description: m[4]! };
}

/** `npm version` commits ("1.2.3") and merge commits carry no information for users. */
export function isNoise(subject: string): boolean {
  return /^v?\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(subject.trim()) || /^Merge (branch|pull request) /.test(subject);
}

export function formatReleaseNotes(input: ReleaseNotesInput): string {
  const commits = input.commits.filter((c) => !isNoise(c.subject)).map(parseCommit);
  const link = (hash: string) =>
    input.repoUrl ? `[\`${hash.slice(0, 7)}\`](${input.repoUrl}/commit/${hash})` : `\`${hash.slice(0, 7)}\``;

  const out: string[] = [];
  if (input.mcaddon) {
    out.push(
      "## Install",
      "",
      `Download **${input.mcaddon}** below and open it: Minecraft imports both the behavior pack and the resource pack.`,
      "",
    );
  }

  const remaining = new Set(commits);
  const sections: string[] = [];
  for (const section of SECTIONS) {
    const items = [...remaining].filter((c) => section.match(c));
    if (!items.length) continue;
    for (const c of items) remaining.delete(c);
    sections.push(`### ${section.title}`, "");
    for (const c of items) {
      const scope = c.scope ? `**${c.scope}:** ` : "";
      sections.push(`- ${scope}${c.description} (${link(c.hash)})`);
    }
    sections.push("");
  }

  out.push("## Changes", "");
  if (sections.length) out.push(...sections);
  else out.push("No changes since the previous release.", "");

  if (input.repoUrl && input.previousTag) {
    out.push(`**Full changelog:** ${input.repoUrl}/compare/${input.previousTag}...${input.tag}`);
  } else if (!input.previousTag) {
    out.push("_First release._");
  }
  return `${out.join("\n").trimEnd()}\n`;
}

// ---------------------------------------------------------------------------
// git helpers
// ---------------------------------------------------------------------------

export async function refExists(ref: string): Promise<boolean> {
  try {
    await capture("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

/** Latest v* tag strictly before `ref` (for an untagged ref: the latest tag reachable from it). */
export async function previousTag(ref: string, isTag = true): Promise<string | undefined> {
  try {
    return await capture("git", ["describe", "--tags", "--abbrev=0", "--match", "v*", isTag ? `${ref}^` : ref]);
  } catch {
    return undefined; // first release
  }
}

export async function commitsBetween(from: string | undefined, to: string): Promise<Commit[]> {
  const range = from ? `${from}..${to}` : to;
  const out = await capture("git", ["log", "--no-merges", "--format=%H%x1f%s", range]);
  return out
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [hash, subject] = line.split("\x1f") as [string, string];
      return { hash, subject };
    });
}

/** https://github.com/owner/repo from Actions env or the `origin` remote. */
export async function repositoryUrl(): Promise<string | undefined> {
  const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repo } = process.env;
  if (server && repo) return `${server}/${repo}`;
  try {
    return normalizeRemoteUrl(await capture("git", ["remote", "get-url", "origin"]));
  } catch {
    return undefined;
  }
}

export function normalizeRemoteUrl(remote: string): string | undefined {
  const ssh = /^git@([^:]+):(.+?)(?:\.git)?$/.exec(remote.trim());
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`;
  const https = /^https?:\/\/(?:[^@/]+@)?([^/]+)\/(.+?)(?:\.git)?\/?$/.exec(remote.trim());
  return https ? `https://${https[1]}/${https[2]}` : undefined;
}

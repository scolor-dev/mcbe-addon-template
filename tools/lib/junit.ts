import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export interface TestCaseResult {
  name: string;
  classname: string;
  status: "passed" | "failed" | "skipped";
  message?: string;
  durationSec?: number;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function writeJUnit(path: string, suite: string, cases: TestCaseResult[], log?: string): Promise<void> {
  const failures = cases.filter((c) => c.status === "failed").length;
  const skipped = cases.filter((c) => c.status === "skipped").length;
  const body = cases
    .map((c) => {
      const open = `    <testcase classname="${esc(c.classname)}" name="${esc(c.name)}" time="${c.durationSec ?? 0}"`;
      if (c.status === "passed") return `${open}/>`;
      const inner =
        c.status === "failed"
          ? `<failure message="${esc(c.message ?? "failed")}">${esc(c.message ?? "")}</failure>`
          : "<skipped/>";
      return `${open}>${inner}</testcase>`;
    })
    .join("\n");
  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites>\n` +
    `  <testsuite name="${esc(suite)}" tests="${cases.length}" failures="${failures}" skipped="${skipped}">\n` +
    `${body}\n` +
    (log ? `    <system-out>${esc(log)}</system-out>\n` : "") +
    `  </testsuite>\n</testsuites>\n`;
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, xml);
}

/** Appends a Markdown table to the GitHub Actions job summary (no-op locally). */
export async function writeStepSummary(title: string, cases: TestCaseResult[], extra = ""): Promise<void> {
  const file = process.env["GITHUB_STEP_SUMMARY"];
  if (!file) return;
  const icon = { passed: "✅", failed: "❌", skipped: "⏭️" } as const;
  const rows = cases.map((c) => `| ${icon[c.status]} | \`${c.name}\` | ${(c.message ?? "").replace(/\|/g, "\\|")} |`);
  await appendFile(file, `### ${title}\n\n| | Test | Details |\n|---|---|---|\n${rows.join("\n")}\n\n${extra}\n`);
}

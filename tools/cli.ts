#!/usr/bin/env node
/**
 * Add-on toolchain entry point.  Usage: node tools/cli.ts <command> [options]
 * Every npm script in package.json is a thin alias for one of these commands.
 */
import { parseArgs } from "node:util";
import { loadEnvFile } from "./lib/config.ts";
import { type Command } from "./lib/command.ts";
import { log, paint, UserError } from "./lib/log.ts";

import bds from "./commands/bds.ts";
import build from "./commands/build.ts";
import check from "./commands/check.ts";
import deploy from "./commands/deploy.ts";
import dev from "./commands/dev.ts";
import doctor from "./commands/doctor.ts";
import pkg from "./commands/package.ts";
import releaseNotes from "./commands/release-notes.ts";
import setup from "./commands/setup.ts";
import sync from "./commands/sync.ts";
import test from "./commands/test.ts";
import upgrade from "./commands/upgrade.ts";

const commands: Command[] = [setup, dev, build, deploy, check, sync, test, pkg, releaseNotes, bds, upgrade, doctor];

function printOverview(): void {
  console.log(`${paint("bold", "Usage:")} node tools/cli.ts <command> [options]   (or: npm run <command>)\n`);
  console.log(paint("bold", "Commands:"));
  const width = Math.max(...commands.map((c) => c.name.length));
  for (const c of commands) console.log(`  ${c.name.padEnd(width)}  ${c.summary}`);
  console.log(`\nRun ${paint("cyan", "node tools/cli.ts <command> --help")} for details.`);
}

function printHelp(c: Command): void {
  console.log(`${paint("bold", "Usage:")} node tools/cli.ts ${c.name}${c.args ? ` ${c.args}` : ""} [options]\n`);
  console.log(c.description ?? c.summary);
  const opts = Object.entries(c.options ?? {});
  if (opts.length) {
    console.log(`\n${paint("bold", "Options:")}`);
    const fmt = opts.map(([name, o]) => {
      const flag = `${o.short ? `-${o.short}, ` : "    "}--${name}${o.type === "string" ? ` ${o.value ?? "<value>"}` : ""}`;
      return [flag, o.description + (o.default !== undefined ? ` (default: ${String(o.default)})` : "")] as const;
    });
    const width = Math.max(...fmt.map(([f]) => f.length));
    for (const [f, d] of fmt) console.log(`  ${f.padEnd(width)}  ${d}`);
  }
  if (c.examples?.length) {
    console.log(`\n${paint("bold", "Examples:")}`);
    for (const e of c.examples) console.log(`  ${e}`);
  }
}

async function main(argv: string[]): Promise<number> {
  const [name, ...rest] = argv;
  if (!name || name === "help" || name === "--help" || name === "-h") {
    if (rest[0]) {
      const c = commands.find((x) => x.name === rest[0]);
      if (c) {
        printHelp(c);
        return 0;
      }
    }
    printOverview();
    return 0;
  }
  const command = commands.find((c) => c.name === name);
  if (!command) {
    log.error(`Unknown command "${name}".`);
    printOverview();
    return 1;
  }

  const options = Object.fromEntries(
    Object.entries(command.options ?? {}).map(([k, o]) => {
      const { description: _d, value: _v, ...spec } = o;
      return [k, spec];
    }),
  );
  const { values, positionals } = parseArgs({
    args: rest,
    options: { ...options, help: { type: "boolean", short: "h" } },
    allowPositionals: true,
    strict: true,
  });
  if (values["help"]) {
    printHelp(command);
    return 0;
  }

  loadEnvFile();
  const code = await command.run({ values, positionals });
  return typeof code === "number" ? code : 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    if (err instanceof UserError || (err instanceof Error && err.name === "UserError")) log.error(err.message);
    else if (err instanceof TypeError && "code" in err && String(err.code).startsWith("ERR_PARSE_ARGS")) {
      log.error(`${err.message}\nRun with --help for usage.`);
    } else console.error(err);
    process.exitCode = 1;
  },
);

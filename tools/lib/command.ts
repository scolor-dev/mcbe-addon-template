import { type ParseArgsConfig } from "node:util";

export type OptionSpec = NonNullable<ParseArgsConfig["options"]>[string] & {
  description: string;
  /** Placeholder shown in help, e.g. "<target>". */
  value?: string;
};

export interface Command {
  name: string;
  summary: string;
  /** Positional usage, e.g. "[smoke|gametest|all]". */
  args?: string;
  description?: string;
  options?: Record<string, OptionSpec>;
  examples?: string[];
  run(ctx: { values: Record<string, string | boolean | undefined>; positionals: string[] }): Promise<number | void>;
}

export const defineCommand = (c: Command): Command => c;

/**
 * Thin helpers over @minecraft/server-gametest so every test:
 *  - runs in the generated empty arena structure (<namespace>_test:arena, 8x8x8 of air),
 *  - is tagged "addon" (what `npm run test:gametest` runs),
 *  - gets a sensible default timeout.
 */
import { register, type RegistrationBuilder, type Test } from "@minecraft/server-gametest";

export const ARENA = `${ADDON_NAMESPACE}_test:arena`;
export const DEFAULT_TAG = "addon";

export interface GameTestOptions {
  /** Ticks before the test fails with a timeout (20 ticks = 1 second). Default 100. */
  maxTicks?: number;
  /** Extra tags, runnable with `npm run test:gametest -- --tag <tag>`. */
  tags?: string[];
}

/** A test that interacts with the world. Call `test.succeed()` / `test.succeedWhen…()` to finish. */
export function gameTest(
  suite: string,
  name: string,
  fn: (test: Test) => void | Promise<void>,
  opts: GameTestOptions = {},
): RegistrationBuilder {
  const builder = register(suite, name, (test) => {
    const result = fn(test);
    if (result instanceof Promise) result.catch((err: unknown) => test.fail(String(err)));
  })
    .structureName(ARENA)
    .maxTicks(opts.maxTicks ?? 100)
    .tag(DEFAULT_TAG);
  for (const tag of opts.tags ?? []) builder.tag(tag);
  return builder;
}

/** A synchronous logic test: passes unless an assertion throws. */
export function unitTest(suite: string, name: string, fn: (test: Test) => void, opts: GameTestOptions = {}) {
  return gameTest(
    suite,
    name,
    (test) => {
      fn(test);
      test.succeed();
    },
    opts,
  );
}

const show = (v: unknown) => (typeof v === "string" ? JSON.stringify(v) : (JSON.stringify(v) ?? String(v)));

/** Deep (JSON) equality assertion with a readable failure message. */
export function assertEqual<T>(test: Test, actual: T, expected: T, label = "value"): void {
  test.assert(show(actual) === show(expected), `${label}: expected ${show(expected)}, got ${show(actual)}`);
}

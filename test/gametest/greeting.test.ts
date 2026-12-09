import { greeting, MAX_NAME_LENGTH, normalizeName } from "../../src/lib/greeting";
import { assertEqual, unitTest } from "./framework";

unitTest("greeting", "trims_whitespace", (test) => {
  assertEqual(test, normalizeName("  Alex  ", "Steve"), "Alex");
});

unitTest("greeting", "falls_back_when_empty", (test) => {
  assertEqual(test, normalizeName(undefined, "Steve"), "Steve");
  assertEqual(test, normalizeName("   ", "Steve"), "Steve");
});

unitTest("greeting", "caps_long_names", (test) => {
  const name = normalizeName("x".repeat(100), "Steve");
  assertEqual(test, name.length, MAX_NAME_LENGTH, "length");
  test.assert(name.endsWith("…"), "long names end with an ellipsis");
});

unitTest("greeting", "uses_namespaced_translation_key", (test) => {
  assertEqual(test, greeting("Alex"), { translate: `${ADDON_NAMESPACE}.greeting`, with: ["Alex"] });
});

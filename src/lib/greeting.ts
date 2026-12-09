import type { RawMessage } from "@minecraft/server";

export const MAX_NAME_LENGTH = 32;

/**
 * Normalises a user-supplied name: trims whitespace, falls back when empty,
 * and caps the length so chat stays readable.
 */
export function normalizeName(input: string | undefined, fallback: string): string {
  const name = (input ?? "").trim();
  if (name.length === 0) return fallback;
  return name.length > MAX_NAME_LENGTH ? `${name.slice(0, MAX_NAME_LENGTH - 1)}…` : name;
}

/** A translatable greeting. The text lives in packs/RP/texts/*.lang. */
export function greeting(name: string): RawMessage {
  return { translate: `${ADDON_NAMESPACE}.greeting`, with: [name] };
}

export function welcome(commandName: string): RawMessage {
  return { translate: `${ADDON_NAMESPACE}.welcome`, with: [commandName] };
}

import {
  CommandPermissionLevel,
  CustomCommandParamType,
  CustomCommandStatus,
  Player,
  system,
  world,
} from "@minecraft/server";
import { greeting, normalizeName } from "../lib/greeting";

export const HELLO_COMMAND = `${ADDON_NAMESPACE}:hello`;

/** `/<namespace>:hello [name]` — greets the given name (or the caller). */
export function registerHelloCommand(): void {
  system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    customCommandRegistry.registerCommand(
      {
        name: HELLO_COMMAND,
        description: "Say hello",
        permissionLevel: CommandPermissionLevel.Any,
        optionalParameters: [{ name: "name", type: CustomCommandParamType.String }],
      },
      (origin, name?: string) => {
        const caller = origin.sourceEntity instanceof Player ? origin.sourceEntity.name : "World";
        const message = greeting(normalizeName(name, caller));
        // Command callbacks run in read-only mode; defer world changes to the next tick.
        system.run(() => world.sendMessage(message));
        return { status: CustomCommandStatus.Success };
      },
    );
  });
}

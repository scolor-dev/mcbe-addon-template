import { world } from "@minecraft/server";
import { welcome } from "../lib/greeting";
import { HELLO_COMMAND } from "./hello-command";

/** Greets players the first time they spawn after joining. */
export function registerWelcome(): void {
  world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
    if (!initialSpawn) return;
    player.sendMessage(welcome(`/${HELLO_COMMAND}`));
  });
}

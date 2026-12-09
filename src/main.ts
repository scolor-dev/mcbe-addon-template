/**
 * Entry point of the behavior pack's script module.
 * Keep this file thin: import and register features from ./features.
 */
import { registerHelloCommand } from "./features/hello-command";
import { registerWelcome } from "./features/welcome";

registerHelloCommand();
registerWelcome();

if (ADDON_DEV) console.log(`[${ADDON_NAMESPACE}] v${ADDON_VERSION} loaded (development build)`);

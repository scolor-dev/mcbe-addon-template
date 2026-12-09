import { styleText } from "node:util";

type Color = Parameters<typeof styleText>[0];
const paint = (color: Color, text: string): string =>
  process.stdout.isTTY && !process.env["NO_COLOR"] ? styleText(color, text) : text;

export const log = {
  info: (msg: string): void => console.log(`${paint("cyan", "ℹ")} ${msg}`),
  step: (msg: string): void => console.log(`${paint("magenta", "▸")} ${paint("bold", msg)}`),
  success: (msg: string): void => console.log(`${paint("green", "✔")} ${msg}`),
  warn: (msg: string): void => console.warn(`${paint("yellow", "⚠")} ${msg}`),
  error: (msg: string): void => console.error(`${paint("red", "✖")} ${msg}`),
  dim: (msg: string): void => console.log(paint("gray", msg)),
};

export { paint };

/** An error whose message is shown to the user without a stack trace. */
export class UserError extends Error {
  override name = "UserError";
}

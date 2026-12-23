import { commandArgs } from "./cli_switches.ts";
import { AsyncLocalStorage } from "node:async_hooks";

/** Run holds flags and pending output for one CLI invocation. */
export interface Run {
  server: boolean;
  quiet: boolean;
  strict: boolean;
  dryRun: boolean;
  jsonAlias?: boolean;
  json: boolean;
  diagnostics: string[];
  messages: string[];
  warned: boolean;
  result?: unknown;
}

const runs = new AsyncLocalStorage<Run>();

/** cliFlags returns the options for this invocation, including concurrent main calls. */
export function cliFlags() {
  return runs.getStore();
}

/** cliResult supplies structured output for a command without a native JSON format. */
export function cliResult(result: unknown) {
  const run = cliFlags();
  if (run?.json) run.result = result;
}

/** cliConsole keeps successful quiet runs silent without replacing the process console. */
export const cliConsole = {
  log(message: string) {
    const run = cliFlags();
    if (run?.quiet && run.server) return;
    if (run?.json && run.result !== undefined) return;
    if (run?.json || run?.quiet) run.messages.push(message);
    else console.log(message);
  },
  error(message: string) {
    const run = cliFlags();
    if (run?.quiet && !run.server) run.diagnostics.push(message);
    else console.error(message);
  },
  warn(message: string) {
    const run = cliFlags();
    if (run?.strict) {
      run.warned = true;
      this.error("Error: " + message.replace(/^warning: /i, ""));
      return;
    }
    if (run?.quiet && !run.server) run.diagnostics.push(message);
    else console.warn(message);
  },
};

/** withCliFlags handles shared switches, leaving native parsers and -- literals intact. */
export async function withCliFlags(
  command: string,
  args: readonly string[],
  execute: (args: readonly string[]) => Promise<number>,
): Promise<number> {
  const run: Run = {
    server: false,
    quiet: false,
    strict: false,
    dryRun: false,
    json: false,
    diagnostics: [],
    messages: [],
    warned: false,
  };
  const rest = commandArgs(command, args, run);
  if (!rest) {
    console.error("Error: --apply and --dry-run cannot be used together.");
    return 2;
  }
  return runs.run(run, async () => {
    let code = await execute(rest);
    if (run.warned && code === 0) code = 1;
    if (run.quiet && code === 0) return code;
    for (const line of run.diagnostics) console.error(line);
    if (run.json)
      console.log(
        JSON.stringify(
          run.result ?? { ok: code === 0, messages: run.messages },
        ),
      );
    else if (run.quiet) for (const line of run.messages) console.log(line);
    return code;
  });
}

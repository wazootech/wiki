import type { Run } from "./cli_flags.ts";
// A value can literally be "--quiet", especially in a file edit.
const takesValue = new Set(
  `-f --format -o --output --output-dir --from --field
--site-dir --mode --jq --host --port --set --type --body --heading --content --expect
--repo --graph-context-wiki --site-base-url --site-url-style --site-layout
--graph-content-predicate --link-style --graph-base-iri --graph-implicit-types-policy
--template --input --graph-implicit-types`.split(/\s+/),
);

/** commandArgs leaves native parsers and literal values intact. */
export function commandArgs(
  command: string,
  args: readonly string[],
  run: Run,
) {
  const rest: string[] = [];
  let apply = false;
  let fileJson = false;
  const server =
    command === "serve" ||
    command === "mcp" ||
    (command === "auth" && args.includes("serve"));
  run.server = server;
  const nativeJson = ["check", "lint", "edit", "file"].includes(command);
  const nativeDry = ["fix", "link", "update"].includes(command);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--") {
      rest.push(...args.slice(i));
      break;
    }
    if (takesValue.has(arg) && i + 1 < args.length) {
      rest.push(arg, args[++i]!);
      continue;
    }
    if (arg === "--json" && command === "file" && !rest.length) {
      fileJson = true;
      continue;
    }
    if (arg === "--quiet") {
      run.quiet = true;
      continue;
    }
    if (arg === "--strict" && !server) {
      run.strict = true;
      if (command !== "check" && command !== "lint") continue;
    }
    if (arg === "--json" && !nativeJson && !server) {
      if (command === "query" || command === "export") {
        run.jsonAlias = true;
        rest.push("--format=json");
      } else run.json = true;
      continue;
    }
    if (
      arg === "--dry-run" &&
      !nativeDry &&
      !server &&
      !["check", "lint", "graph", "auth"].includes(command)
    ) {
      run.dryRun = true;
      continue;
    }
    if (arg === "--apply") apply = true;
    rest.push(arg);
  }
  if (fileJson) rest.splice(1, 0, "--json");
  if (run.dryRun && apply) return null;
  if (rest.includes("--help") || rest.includes("-h")) run.json = false;
  return rest;
}

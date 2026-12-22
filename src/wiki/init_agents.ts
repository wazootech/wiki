import * as sys from "./sys.ts";
import { join } from "@std/path";
import { isSymlink, pathExists } from "./fspath.ts";

/** existingAgents checks for local instructions, including dangling symlinks. */
export function existingAgents(root: string): boolean {
  const path = join(root, "AGENTS.md");
  return pathExists(path) || isSymlink(path);
}

/** agentGuidance describes where to edit pages and how to validate them. */
function agentGuidance(inputs?: readonly string[] | null): string {
  const location = inputs?.length
    ? inputs.map((path) => `\`${path}\``).join(", ")
    : "the folders listed under `wiki.input` in `wiki.yml`";
  return `Edit wiki pages in ${location}. Run \`wiki lint --strict\` and \`wiki check --strict\` from the project root.`;
}

const encoder = new TextEncoder();

/** addAgents writes missing guidance or returns a suggestion for an existing file. */
export function addAgents(
  root: string,
  created: string[],
  written: string[],
  inputs?: readonly string[] | null,
): string {
  const path = join(root, "AGENTS.md");
  if (written.includes(path)) return "";
  const guidance = agentGuidance(inputs);
  if (existingAgents(root))
    return "\nAGENTS.md already exists. Consider adding: " + guidance;
  writeNewFile(path, "# Wiki\n\n" + guidance + "\n", created);
  written.push(path);
  return "";
}

/** writeNewFile creates a scaffold file exclusively and tracks it for rollback. */
export function writeNewFile(
  path: string,
  text: string,
  created: string[],
): void {
  const file = sys.openSync(path, { write: true, createNew: true });
  created.push(path);
  try {
    const bytes = encoder.encode(text);
    let offset = 0;
    while (offset < bytes.length) {
      const written = file.writeSync(bytes.subarray(offset));
      if (written === 0) throw new Error(`Could not finish writing ${path}`);
      offset += written;
    }
  } finally {
    file.close();
  }
}

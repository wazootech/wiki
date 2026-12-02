/**
 * check-package installs the published form of this package into an empty
 * project and uses it the way a stranger would: as a library on Node.js, Bun and
 * Deno, and as the `wiki` command with npx, bunx and Deno. The types compile
 * too. The source tests cannot see a missing file or a wrong `exports` path.
 *
 * Usage: `bun scripts/check-package.ts [target]`. The target is a tarball path
 * or a registry spec such as `<package name>@<version>`. Without one, it packs
 * the current `dist/`, so run `bun run build` first.
 */
import { deepStrictEqual, equal, match, ok } from "node:assert/strict";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import process from "node:process";
import { writeVault } from "./package-vault.ts";
import { runTool } from "./run-tool.ts";

type Exports = Record<string, { values: string[]; types: string[] }>;

const repository = resolve(import.meta.dirname, "..");
const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(path, "utf8"));
const { name } = readJson(join(repository, "package.json")) as { name: string };
/** expectedExports is every name each export must have, by kind. */
const expectedExports = readJson(
  join(repository, "scripts/package-exports.json"),
) as Exports;

const temp = mkdtempSync(join(tmpdir(), "check-package-"));
const project = join(temp, "project");
/** Nothing is installed here, so a command that runs in it fetches the package. */
const empty = join(temp, "empty");

/** findTarget returns what to install: the argument, or a fresh pack. */
function findTarget(): string {
  const argument = process.argv[2];
  if (argument) return existsSync(argument) ? resolve(argument) : argument;
  const pack = ["pack", "--silent", "--pack-destination", temp];
  return join(temp, runTool(repository, "npm", pack));
}

/** checkTypes compiles an import of every exported name, with strict settings. */
function checkTypes(): void {
  const imports = Object.entries(expectedExports).map(
    ([path, { values, types }], index) => {
      const names = [...values, ...types].map((n) => `${n} as ${n}${index}`);
      return `import type { ${names.join(", ")} } from "${name}${path.slice(1)}";`;
    },
  );
  imports.push(
    `import { Wiki } from "${name}";`,
    `export const report = await Wiki.load("wiki.yml").check(null, { strict: true });`,
    "export const count: number = report.errors.length;",
  );
  writeFileSync(join(project, "types.ts"), imports.join("\n"));
  const flags =
    "--noEmit --strict --module nodenext --target es2022 --lib es2022,dom --skipLibCheck false";
  const compiler = join(repository, "node_modules/typescript/bin/tsc");
  runTool(project, "node", [compiler, ...flags.split(" "), "types.ts"]);
  runTool(project, "deno", ["check", "types.ts"]);
}

/** checkLibrary runs the probe on each runtime and compares what they saw. */
function checkLibrary(): void {
  cpSync(
    join(repository, "scripts/package-probe.mjs"),
    join(project, "probe.mjs"),
  );
  const expected = runTool(project, "node", ["probe.mjs", name]);
  const { exports } = JSON.parse(expected) as { exports: string[][] };
  const wanted = Object.values(expectedExports).map(({ values }) => values);
  deepStrictEqual(exports, wanted, "differs from scripts/package-exports.json");
  equal(runTool(project, "bun", ["probe.mjs", name]), expected);
  equal(runTool(project, "deno", ["run", "-A", "probe.mjs", name]), expected);
}

/** checkCommand runs `wiki` in every way a user can start it. */
function checkCommand(target: string, version: string): void {
  // Deno skips day-old releases by default, and this one may be minutes old.
  const deno = ["deno", "run", "-A", "--minimum-dependency-age=0"];
  const ways: [folder: string, ...command: string[]][] = [
    [empty, "npx", "--yes", `--package=${target}`, "wiki"],
    [empty, "bunx", "--package", target, "wiki"],
    [project, "npx", "--no-install", "wiki"],
    [project, ...deno, `npm:${name}`],
    [project, ...deno, `npm:${name}/cli`],
  ];
  if (!existsSync(target)) ways.push([empty, ...deno, `npm:${target}`]);
  const select = "SELECT ?n WHERE { ?p <https://schema.org/name> ?n }";
  for (const [folder, tool, ...args] of ways) {
    const wiki = (...more: string[]) =>
      runTool(folder, tool!, [...args, ...more]);
    // A release candidate can be the build of the release, with only the version
    // in package.json changed.
    const said = wiki("--version").replace("wiki, version ", "");
    ok(said === version || version.startsWith(`${said}-rc.`), said);
    equal(wiki("-c", "vault/wiki.yml", "check", "--strict"), "");
    match(wiki("-c", "vault/wiki.yml", "query", select), /^Ada$/m);
    let failed = false;
    try {
      wiki("no-such-command");
    } catch {
      failed = true;
    }
    equal(failed, true, `${tool} hid a failure`);
    console.log(`ok: ${[tool, ...args].join(" ").replace(temp, "")}`);
  }
}

try {
  const target = findTarget();
  for (const folder of [project, empty]) writeVault(folder);
  const manifest = '{"private":true,"type":"module"}';
  writeFileSync(join(project, "package.json"), manifest);
  // Without --prefer-online, a retry reuses npm's 5-minute-old listing.
  // Peers are installed by default, whatever this computer's npm settings are.
  const flags =
    "--prefer-online --legacy-peer-deps=false --no-audit --no-fund".split(" ");
  runTool(project, "npm", ["install", ...flags, target]);
  const installed = join(project, "node_modules", name);
  // The build drops the bundled code's copyright comments.
  equal(existsSync(join(installed, "THIRD_PARTY_NOTICES.md")), true);
  const { version } = readJson(join(installed, "package.json")) as {
    version: string;
  };
  checkTypes();
  checkLibrary();
  checkCommand(target, version);
  console.log(`${name}@${version} works on Node.js, Bun and Deno.`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}

import { cliConsole as console } from "./cli_flags.ts";
import * as sys from "./sys.ts";
import { errorText, UpgradeError } from "./errors.ts";
import { basename, dirname, join, normalize } from "@std/path";

import { VERSION } from "./version.ts";

/** The npm package every release of the CLI is published as. */
export const NPM_PACKAGE = "@wazootech/wiki";
/** The npm package's name up to 0.7.3. It gets no newer versions. */
export const OLD_NPM_PACKAGE = "wazootech-wiki";
export const NPM_METADATA_URL = `https://registry.npmjs.org/${NPM_PACKAGE}`;
export const GITHUB_RELEASES_URL =
  "https://github.com/wazootech/wiki/releases/latest";

/** How to upgrade an npm or Bun install. */
const NPM_UPGRADE = `For an npm install, run npm install -g ${NPM_PACKAGE}@latest (global) or npm install ${NPM_PACKAGE}@latest (project-local); with Bun, run bun add -g ${NPM_PACKAGE}@latest.`;

/** How to move an npm or Bun install to the package's new name. */
const NPM_RENAME = [
  `The npm package ${OLD_NPM_PACKAGE} is now ${NPM_PACKAGE}, and the old name gets no new versions.`,
  "Both install the wiki command, so remove the old one first:",
  `  npm uninstall -g ${OLD_NPM_PACKAGE}`,
  `  npm install -g ${NPM_PACKAGE}`,
  "Leave out -g for a project-local install. With Bun, run bun remove -g and bun add -g instead.",
];

/** How to upgrade the binary a `wazootech-wiki` wheel installed. */
const PYPI_UPGRADE =
  "For a PyPI install, run pip install -U wazootech-wiki, or uv tool upgrade wazootech-wiki for a uv tool install.";

export interface UpgradeOptions {
  readonly dryRun?: boolean;
  readonly checkOnly: boolean;
  readonly yes: boolean;
  readonly verbose: boolean;
}

export interface CommandResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * Why `wiki upgrade` declines to run, when npm cannot answer.
 *
 * `unreachable` is a transient condition; `not-released` means the package has
 * no stable version on npm, so there is nothing to compare against. Both exit 0,
 * and both say so on stdout: a caller that cannot tell "deferred" from "up to
 * date" by exit code alone still sees which happened in the message.
 */
type DeferredReason = "not-released" | "unreachable";

export type InstallTarget =
  | { readonly kind: "global"; readonly root: string }
  | { readonly kind: "standalone"; readonly path: string }
  | { readonly kind: "pypi"; readonly path: string }
  | { readonly kind: "npm"; readonly packageName: string }
  | { readonly kind: "non-global" };

export interface UpgradeDependencies {
  readonly fetchMetadata: (url: string) => Promise<Response>;
  readonly runCommand: (
    executable: string,
    args: readonly string[],
  ) => Promise<CommandResult>;
  readonly confirm: (message: string) => Promise<boolean>;
  readonly findInstallTarget: () => Promise<InstallTarget>;
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  readonly currentVersion: string;
  readonly denoExecutable: string;
}

interface ParsedVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: readonly (string | number)[];
}

const VERSION_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const TEXT_DECODER = new TextDecoder();
const TEXT_ENCODER = new TextEncoder();

function parseVersion(version: string): ParsedVersion | null {
  const match = VERSION_PATTERN.exec(version);
  if (!match) return null;
  const prerelease = match[4]
    ? match[4].split(".").map((identifier) => {
        if (/^\d+$/.test(identifier)) {
          if (identifier.length > 1 && identifier.startsWith("0")) return null;
          return Number(identifier);
        }
        return identifier;
      })
    : [];
  if (prerelease.some((identifier) => identifier === null)) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: prerelease as (string | number)[],
  };
}

function compareVersions(left: ParsedVersion, right: ParsedVersion): number {
  for (const key of ["major", "minor", "patch"] as const) {
    if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1;
  }
  if (left.prerelease.length === 0 || right.prerelease.length === 0) {
    if (left.prerelease.length === right.prerelease.length) return 0;
    return left.prerelease.length === 0 ? 1 : -1;
  }
  const sharedLength = Math.min(
    left.prerelease.length,
    right.prerelease.length,
  );
  for (let index = 0; index < sharedLength; index++) {
    const leftPart = left.prerelease[index]!;
    const rightPart = right.prerelease[index]!;
    if (leftPart === rightPart) continue;
    if (typeof leftPart === "number" && typeof rightPart === "number") {
      return leftPart < rightPart ? -1 : 1;
    }
    if (typeof leftPart === "number") return -1;
    if (typeof rightPart === "number") return 1;
    return leftPart < rightPart ? -1 : 1;
  }
  if (left.prerelease.length === right.prerelease.length) return 0;
  return left.prerelease.length < right.prerelease.length ? -1 : 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The version a plain `npm install` would give: the `latest` tag, or else the
 * highest stable version. Prereleases never count, because npm points `latest`
 * at one until the first stable version is out. Returns null if there is no
 * stable version at all.
 */
function latestVersionFromMetadata(metadata: unknown): string | null {
  if (!isRecord(metadata) || !isRecord(metadata.versions)) {
    throw new UpgradeError("Invalid npm package metadata: missing versions.");
  }
  const { versions } = metadata;
  const stable: { version: string; parsed: ParsedVersion }[] = [];
  for (const version of Object.keys(versions)) {
    const parsed = parseVersion(version);
    if (parsed?.prerelease.length === 0) stable.push({ version, parsed });
  }
  if (stable.length === 0) return null;
  const usable = stable.filter(({ version }) => {
    const details = versions[version];
    return isRecord(details) && !details.deprecated;
  });
  if (usable.length === 0) {
    throw new UpgradeError("Invalid npm package metadata: no usable versions.");
  }
  const tags = metadata["dist-tags"];
  const tagged = isRecord(tags) ? tags.latest : undefined;
  usable.sort((left, right) => compareVersions(right.parsed, left.parsed));
  return (usable.find(({ version }) => version === tagged) ?? usable[0]!)
    .version;
}

class DeferredUpgradeError extends Error {
  readonly reason: DeferredReason;

  constructor(reason: DeferredReason, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DeferredUpgradeError";
    this.reason = reason;
  }
}

function notReleasedError(): DeferredUpgradeError {
  return new DeferredUpgradeError(
    "not-released",
    `New versions of Wiki are published on npm as ${NPM_PACKAGE}, which has no release yet, so there is nothing to upgrade to.`,
  );
}

async function readLatestVersion(
  fetchMetadata: UpgradeDependencies["fetchMetadata"],
): Promise<string> {
  let response: Response;
  try {
    response = await fetchMetadata(NPM_METADATA_URL);
  } catch (error) {
    throw new DeferredUpgradeError(
      "unreachable",
      `Cannot reach npm to check for updates: ${errorMessage(error)}.`,
      { cause: error },
    );
  }
  // The last release under the old names can be out before the new name is.
  if (response.status === 404) throw notReleasedError();
  if (!response.ok) {
    throw new DeferredUpgradeError(
      "unreachable",
      `Cannot reach npm to check for updates: HTTP ${response.status} ${response.statusText}.`,
    );
  }
  let metadata: unknown;
  try {
    metadata = await response.json();
  } catch (error) {
    throw new UpgradeError(
      `Invalid npm package metadata: ${errorMessage(error)}.`,
      { cause: error },
    );
  }
  const latest = latestVersionFromMetadata(metadata);
  if (latest === null) throw notReleasedError();
  return latest;
}

function quoteArgument(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function commandDescription(
  executable: string,
  args: readonly string[],
): string {
  return [executable, ...args].map(quoteArgument).join(" ");
}

async function runDenoCommand(
  executable: string,
  args: readonly string[],
): Promise<CommandResult> {
  const result = await new sys.Command(executable, {
    args: [...args],
    stdin: "null",
    stdout: "piped",
    stderr: "piped",
  }).output();
  return {
    code: result.code,
    stdout: TEXT_DECODER.decode(result.stdout),
    stderr: TEXT_DECODER.decode(result.stderr),
  };
}

async function confirmDefaultYes(message: string): Promise<boolean> {
  if (!sys.stdin.isTerminal()) {
    throw new Error(
      "confirmation required in a non-interactive session; rerun with --yes",
    );
  }
  const reader = sys.stdin.readable.getReader();
  try {
    while (true) {
      await sys.stdout.write(TEXT_ENCODER.encode(`${message} [Y/n] `));
      const chunks: Uint8Array[] = [];
      let byteCount = 0;
      let reachedLineEnd = false;
      while (!reachedLineEnd) {
        const { value, done } = await reader.read();
        if (done || !value) {
          throw new Error("confirmation input ended; rerun with --yes");
        }
        const newline = value.indexOf(10);
        const chunk = newline < 0 ? value : value.subarray(0, newline);
        chunks.push(chunk);
        byteCount += chunk.length;
        reachedLineEnd = newline >= 0;
      }
      const line = new Uint8Array(byteCount);
      let offset = 0;
      for (const chunk of chunks) {
        line.set(chunk, offset);
        offset += chunk.length;
      }
      const answer = TEXT_DECODER.decode(line).trim().toLowerCase();
      if (answer === "" || answer === "y" || answer === "yes") return true;
      if (answer === "n" || answer === "no") return false;
    }
  } finally {
    reader.releaseLock();
  }
}

function isDenoExecutable(path: string): boolean {
  return /^deno(?:[-.]|$)/i.test(basename(path));
}

/** Node or Bun running the engine means an npm package or a checkout. */
export function isNpmRuntime(path: string): boolean {
  return /^(?:node|bun)(?:\.exe)?$/i.test(basename(path));
}

/**
 * The npm package the module at `url` was installed as, under its old or its
 * new name, or null for a source checkout.
 */
export function npmPackageOf(url: string): string | null {
  const names = [
    ...url.matchAll(/\/node_modules\/((?:@[^/]+\/)?[^/]+)(?=\/)/g),
  ];
  const name = names.at(-1)?.[1];
  return name === NPM_PACKAGE || name === OLD_NPM_PACKAGE ? name : null;
}

function candidateNames(): readonly string[] {
  return sys.build.os === "windows"
    ? ["wiki.cmd", "wiki.bat", "wiki.ps1", "wiki"]
    : ["wiki"];
}

/**
 * Whether a script that `deno install` wrote runs this package, from JSR (up to
 * 0.7.3) or from npm.
 */
export function isWikiDenoShimText(text: string): boolean {
  return (
    /\bdeno(?:\.exe)?\b/i.test(text) &&
    (/(?:jsr:|https:\/\/jsr\.io\/)@wazoo\/wiki(?![\w.-])/i.test(text) ||
      /npm:\/?(?:@wazootech\/wiki|wazootech-wiki)(?![\w.-])/i.test(text))
  );
}

async function isWikiDenoShim(path: string): Promise<boolean> {
  try {
    return isWikiDenoShimText(await sys.readTextFile(path));
  } catch {
    return false;
  }
}

/**
 * The site-packages directories a Python install could pair with `binDir`:
 * `<prefix>/lib/python3.X/{site,dist}-packages` (POSIX venvs, `--user`, uv
 * tools, Debian), `<prefix>/Lib/site-packages` (Windows), and
 * `<prefix>/site-packages` (the Windows `--user` scheme).
 */
function siteDirectoriesFor(binDir: string): string[] {
  const prefix = dirname(binDir);
  const sites = [
    join(prefix, "Lib", "site-packages"),
    join(prefix, "site-packages"),
  ];
  for (const lib of ["lib", "lib64"]) {
    try {
      for (const entry of sys.readDirSync(join(prefix, lib))) {
        if (!entry.isDirectory || !entry.name.startsWith("python")) continue;
        sites.push(join(prefix, lib, entry.name, "site-packages"));
        sites.push(join(prefix, lib, entry.name, "dist-packages"));
      }
    } catch {
      // No such directory: not a POSIX prefix.
    }
  }
  return sites;
}

function samePath(left: string, right: string): boolean {
  const a = normalize(left);
  const b = normalize(right);
  return sys.build.os === "windows"
    ? a.toLowerCase() === b.toLowerCase()
    : a === b;
}

/**
 * Whether `executable` is the binary a `wazootech-wiki` wheel installed.
 *
 * The wheel puts the binary in the Python scripts directory, and pip records
 * its installed path, relative to site-packages, in the dist-info `RECORD`.
 * A match there is proof rather than a guess from the directory name, so a
 * standalone binary someone copied into a scripts directory is not mistaken
 * for a pip install.
 */
export function isPypiInstall(executable: string): boolean {
  let resolved = executable;
  try {
    resolved = sys.realPathSync(executable);
  } catch {
    // Keep the path as given.
  }
  for (const site of siteDirectoriesFor(dirname(resolved))) {
    let entries: sys.DirEntry[];
    try {
      entries = [...sys.readDirSync(site)];
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!/^wazootech_wiki-[^/\\]+\.dist-info$/.test(entry.name)) continue;
      let record: string;
      try {
        record = sys.readTextFileSync(join(site, entry.name, "RECORD"));
      } catch {
        continue;
      }
      for (const line of record.split(/\r?\n/)) {
        const path = line.split(",")[0];
        if (path && samePath(join(site, path), resolved)) return true;
      }
    }
  }
  return false;
}

async function findDefaultInstallTarget(): Promise<InstallTarget> {
  const executable = sys.execPath();
  if (isNpmRuntime(executable)) {
    const packageName = npmPackageOf(import.meta.url);
    return packageName ? { kind: "npm", packageName } : { kind: "non-global" };
  }
  if (!isDenoExecutable(executable)) {
    return isPypiInstall(executable)
      ? { kind: "pypi", path: executable }
      : { kind: "standalone", path: executable };
  }
  try {
    const pathValue = sys.env.get("PATH") ?? "";
    const separator = sys.build.os === "windows" ? ";" : ":";
    const pathEntries = pathValue.split(separator).filter(Boolean);
    const configuredRoot = sys.env.get("DENO_INSTALL_ROOT");
    const searchEntries = configuredRoot
      ? [join(configuredRoot, "bin"), ...pathEntries]
      : pathEntries;
    const seen = new Set<string>();
    for (const directory of searchEntries) {
      const normalizedDirectory = normalize(directory);
      if (seen.has(normalizedDirectory)) continue;
      seen.add(normalizedDirectory);
      for (const name of candidateNames()) {
        const candidate = join(normalizedDirectory, name);
        try {
          const info = await sys.stat(candidate);
          if (!info.isFile) continue;
        } catch {
          continue;
        }
        if (await isWikiDenoShim(candidate)) {
          const root =
            configuredRoot &&
            normalize(join(configuredRoot, "bin")) === normalizedDirectory
              ? configuredRoot
              : dirname(normalizedDirectory);
          return { kind: "global", root };
        }
        return { kind: "non-global" };
      }
    }
  } catch {
    return { kind: "non-global" };
  }
  return { kind: "non-global" };
}

const defaultDependencies: UpgradeDependencies = {
  fetchMetadata: (url) =>
    fetch(url, {
      // The short form, without every version's README and history.
      headers: { Accept: "application/vnd.npm.install-v1+json" },
      signal: AbortSignal.timeout(10_000),
    }),
  runCommand: runDenoCommand,
  confirm: confirmDefaultYes,
  findInstallTarget: findDefaultInstallTarget,
  stdout: (text) => console.log(text),
  stderr: (text) => console.error(text),
  currentVersion: VERSION,
  denoExecutable: sys.execPath(),
};

function errorMessage(error: unknown): string {
  return errorText(error);
}

function updateUnavailableMessage(
  target: InstallTarget,
  latest: string,
): string {
  if (target.kind === "pypi") {
    return [
      "This wiki binary was installed from PyPI (wazootech-wiki), so wiki upgrade cannot replace it.",
      PYPI_UPGRADE,
    ].join("\n");
  }
  if (target.kind === "npm") {
    return [
      `This wiki CLI was installed from npm (${target.packageName}), so wiki upgrade cannot replace it.`,
      ...(target.packageName === OLD_NPM_PACKAGE ? NPM_RENAME : [NPM_UPGRADE]),
    ].join("\n");
  }
  if (target.kind === "standalone") {
    return [
      "This is a standalone wiki binary; Deno install cannot replace it.",
      `Download the latest release from ${GITHUB_RELEASES_URL}`,
      "Verify SHA256SUMS, replace the binary, and ensure it is on your PATH.",
      // On Windows, `uv tool` and `pipx` copy the binary out of the venv, so
      // `isPypiInstall` cannot see its RECORD; name the PyPI route anyway.
      `If it came from PyPI, upgrade it there instead. ${PYPI_UPGRADE}`,
    ].join("\n");
  }
  return [
    "This wiki CLI is not installed as a global Deno command, so wiki upgrade cannot replace it.",
    NPM_UPGRADE,
    "To install or update a global Deno command, run:",
    `  deno install --global --force --allow-all --name wiki npm:${NPM_PACKAGE}@${latest}`,
  ].join("\n");
}

export async function runUpgrade(
  options: UpgradeOptions,
  dependencies: Partial<UpgradeDependencies> = {},
): Promise<number> {
  const deps = { ...defaultDependencies, ...dependencies };
  let latest: string;
  try {
    latest = await readLatestVersion(deps.fetchMetadata);
  } catch (error) {
    // A deferred or unreachable registry is a no-op, not a failure: there is
    // no update to apply either way, so installing nothing is correct and
    // exiting non-zero would make every CI caller red for a condition that
    // resolves itself. The reason is printed so a caller can tell this apart
    // from "you're up to date".
    if (error instanceof DeferredUpgradeError) {
      deps.stdout(error.message);
      return 0;
    }
    deps.stderr(`Error: ${errorMessage(error)}`);
    return 1;
  }

  const current = parseVersion(deps.currentVersion);
  if (!current) {
    deps.stderr(
      `Error: cannot determine current version (${deps.currentVersion}).`,
    );
    return 1;
  }
  const newest = parseVersion(latest);
  if (!newest) {
    deps.stderr(`Error: invalid latest version returned by npm (${latest}).`);
    return 1;
  }
  const outdated = compareVersions(current, newest) < 0;
  if (outdated) {
    deps.stdout(`Update available: ${deps.currentVersion} -> ${latest}`);
  } else {
    deps.stdout(`You're up to date (${deps.currentVersion}).`);
  }

  if (options.dryRun) return 0;
  if (options.checkOnly) return outdated ? 1 : 0;
  if (!outdated) return 0;

  let target: InstallTarget;
  try {
    target = await deps.findInstallTarget();
  } catch (error) {
    deps.stderr(
      `Upgrade failed: cannot determine installation target: ${errorMessage(
        error,
      )}`,
    );
    return 1;
  }
  if (target.kind !== "global") {
    deps.stderr(`Error: ${updateUnavailableMessage(target, latest)}`);
    return 1;
  }

  if (!options.yes) {
    let confirmed: boolean;
    try {
      confirmed = await deps.confirm("Upgrade now?");
    } catch (error) {
      deps.stderr(`Error: ${errorMessage(error)}.`);
      return 1;
    }
    if (!confirmed) {
      deps.stdout("Upgrade cancelled.");
      return 0;
    }
  }

  const packageSpecifier = `npm:${NPM_PACKAGE}@${latest}`;
  const commandArgs = [
    "install",
    "--global",
    "--force",
    "--no-config",
    "--allow-all",
    "--name",
    "wiki",
    "--root",
    target.root,
    packageSpecifier,
  ];
  if (options.verbose) {
    deps.stdout(
      `Running: ${commandDescription(deps.denoExecutable, commandArgs)}`,
    );
  }

  let result: CommandResult;
  try {
    result = await deps.runCommand(deps.denoExecutable, commandArgs);
  } catch (error) {
    deps.stderr(`Upgrade failed: ${errorMessage(error)}`);
    return 1;
  }
  if (options.verbose) {
    if (result.stdout) deps.stdout(result.stdout.trimEnd());
    if (result.stderr) deps.stderr(result.stderr.trimEnd());
  }
  if (result.code !== 0) {
    const details = [result.stderr.trim(), result.stdout.trim()]
      .filter(Boolean)
      .join("\n");
    deps.stderr(
      `Upgrade failed (Deno exited with code ${result.code})${
        details ? `: ${details}` : "."
      }`,
    );
    if (/minimum dependency (?:age|date)/i.test(details)) {
      deps.stderr(
        [
          "Deno waits a day before it installs a new release. Try again later, or run:",
          `  deno install --global --force --allow-all --minimum-dependency-age=0 --name wiki --root "${target.root}" ${packageSpecifier}`,
        ].join("\n"),
      );
    }
    return 1;
  }
  deps.stdout(`Upgraded to ${latest}.`);
  return 0;
}

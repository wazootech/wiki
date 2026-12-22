import * as sys from "../src/wiki/sys.ts";
import { test } from "node:test";
import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { fromFileUrl } from "@std/path";

const CLI_ENTRY = fromFileUrl(new URL("../src/wiki/cli.ts", import.meta.url));
const DECODER = new TextDecoder();

interface CliResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function runCli(
  args: readonly string[],
  cwd: string,
): Promise<CliResult> {
  const result = await new sys.Command(sys.execPath(), {
    args: ["run", "--quiet", "--allow-all", CLI_ENTRY, ...args],
    cwd,
    stdout: "piped",
    stderr: "piped",
  }).output();
  return {
    code: result.code,
    stdout: DECODER.decode(result.stdout),
    stderr: DECODER.decode(result.stderr),
  };
}

function createRoot(): string {
  return sys.makeTempDirSync({ prefix: "wiki-cli-lifecycle-" });
}

function cleanup(root: string): void {
  sys.removeSync(root, { recursive: true });
}

test("init scaffolds a wiki and honors repo-derived defaults", async () => {
  const root = createRoot();
  try {
    const result = await runCli(["init", "--repo", "wazootech/wiki"], root);
    assertEquals(result.code, 0, result.stderr);
    assertStringIncludes(result.stdout, "Initialized wiki config");
    assertEquals(result.stderr, "");
    assert(sys.statSync(`${root}/wiki.yml`).isFile);
    assert(sys.statSync(`${root}/README.md`).isFile);
    assert(sys.statSync(`${root}/wiki`).isDirectory);
    const config = sys.readTextFileSync(`${root}/wiki.yml`);
    assertStringIncludes(config, "https://wazootech.github.io/wiki/");
  } finally {
    cleanup(root);
  }
});

test("non-interactive init selects the default namespace and explains how to override it", async () => {
  const root = createRoot();
  try {
    const result = await runCli(["init"], root);
    assertEquals(result.code, 0, result.stderr);
    assertStringIncludes(
      result.stderr,
      "Non-interactive stdin detected — using the default wiki namespace",
    );
    assertStringIncludes(result.stderr, "--repo or --graph-context-wiki");
    assertStringIncludes(
      sys.readTextFileSync(`${root}/wiki.yml`),
      'wiki: "https://wiki.example.org/"',
    );
  } finally {
    cleanup(root);
  }
});

test("init template refuses an existing README without overwriting it", async () => {
  const root = createRoot();
  try {
    sys.writeTextFileSync(`${root}/README.md`, "keep me\n");
    const result = await runCli(["init", "--template", "generic"], root);
    assertEquals(result.code, 1);
    assertStringIncludes(result.stderr, "README.md already exists");
    assertEquals(sys.readTextFileSync(`${root}/README.md`), "keep me\n");
    assertEquals([...sys.readDirSync(root)].length, 1);
  } finally {
    cleanup(root);
  }
});

test("source lifecycle commands and install alias run on an empty config", async () => {
  const root = createRoot();
  try {
    sys.writeTextFileSync(`${root}/wiki.yml`, "wiki:\n  input: [wiki]\n");
    sys.mkdirSync(`${root}/wiki`);
    for (const command of ["install", "i"]) {
      const result = await runCli(["-c", "wiki.yml", command], root);
      assertEquals(result.code, 0, result.stderr);
      assertEquals(result.stdout, "No sources to install.\n");
      assertEquals(result.stderr, "");
    }
    const update = await runCli(["-c", "wiki.yml", "update"], root);
    assertEquals(update.code, 0, update.stderr);
    assertEquals(update.stdout, "No sources to update.\n");

    const remove = await runCli(["-c", "wiki.yml", "remove", "missing"], root);
    assertEquals(remove.code, 0, remove.stderr);
    assertEquals(remove.stdout, "Removed source 'missing'.\n");
  } finally {
    cleanup(root);
  }
});

test("upgrade help is local and documents check, confirmation, and verbosity flags", async () => {
  const result = await runCli(["upgrade", "--help"], sys.cwd());
  assertEquals(result.code, 0, result.stderr);
  assertStringIncludes(result.stdout, "wiki upgrade [OPTIONS]");
  assertStringIncludes(result.stdout, "-c, --check");
  assertStringIncludes(result.stdout, "-y, --yes");
  assertStringIncludes(result.stdout, "-v, --verbose");
  assertEquals(result.stderr, "");
});

test("init writes guidance for configured inputs even with CLAUDE.md", async () => {
  const root = createRoot();
  try {
    sys.writeTextFileSync(root + "/CLAUDE.md", "Keep me");
    const result = await runCli(
      ["init", "--input", "notes", "--input", "pages"],
      root,
    );
    assertEquals(result.code, 0, result.stderr);
    const text = sys.readTextFileSync(root + "/AGENTS.md");
    for (const part of [
      "notes",
      "pages",
      "wiki lint --strict",
      "wiki check --strict",
    ])
      assertStringIncludes(text, part);
    assertEquals(sys.readTextFileSync(root + "/CLAUDE.md"), "Keep me");
  } finally {
    cleanup(root);
  }
});

test("init preserves existing guidance and suggests one line", async () => {
  const root = createRoot();
  try {
    sys.writeTextFileSync(root + "/AGENTS.md", "Custom");
    const result = await runCli(["init"], root);
    assertEquals(result.code, 0, result.stderr);
    assertEquals(sys.readTextFileSync(root + "/AGENTS.md"), "Custom");
    const lines = result.stdout.trim().split("\n");
    assertEquals(lines.length, 2);
    assertStringIncludes(lines[1]!, "wiki/");
    assertStringIncludes(lines[1]!, "wiki check --strict");
  } finally {
    cleanup(root);
  }
});

test("init --no-agents skips guidance", async () => {
  const root = createRoot();
  try {
    const result = await runCli(["init", "--no-agents"], root);
    assertEquals(result.code, 0, result.stderr);
    assert(!result.stdout.includes("AGENTS.md"));
    assert(
      ![...sys.readDirSync(root)].some((entry) => entry.name === "AGENTS.md"),
    );
  } finally {
    cleanup(root);
  }
});

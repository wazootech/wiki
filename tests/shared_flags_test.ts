import { test } from "node:test";
import { assert, assertEquals } from "@std/assert";
import { fromFileUrl, join } from "@std/path";
import * as sys from "../src/wiki/sys.ts";

const entry = fromFileUrl(new URL("../src/wiki/cli.ts", import.meta.url));
const decode = new TextDecoder();

async function run(cwd: string, ...args: string[]) {
  const result = await new sys.Command(sys.execPath(), {
    args: [entry, ...args],
    cwd,
    stdout: "piped",
    stderr: "piped",
  }).output();
  return {
    code: result.code,
    out: decode.decode(result.stdout),
    err: decode.decode(result.stderr),
  };
}

async function fixture(body: (root: string) => Promise<void>) {
  const root = sys.makeTempDirSync({ prefix: "wiki-flags-" });
  try {
    sys.mkdirSync(join(root, "wiki"));
    sys.writeTextFileSync(join(root, "wiki.yml"), "wiki:\n  input: [wiki]\n");
    sys.writeTextFileSync(
      join(root, "wiki", "Page.md"),
      "#   Page\n\nSee [[Missing]].\n",
    );
    await body(root);
  } finally {
    sys.removeSync(root, { recursive: true });
  }
}

test("quiet hides both streams only on success", () =>
  fixture(async (root) => {
    assertEquals(await run(root, "lint", "--quiet", "--json", "-v"), {
      code: 0,
      out: "",
      err: "",
    });
    const failure = await run(root, "--quiet", "lint", "--strict", "--json");
    assertEquals(failure.code, 1);
    assert(failure.err.includes("Errors:"));
    const report = JSON.parse(failure.out);
    assertEquals(report.ok, false);
    assertEquals(report.issues[0].severity, "error");
    assertEquals((await run(root, "fmt", "--quiet", "--bad")).code, 2);
  }));

test("dry-run and strict preflight preserve existing output", () =>
  fixture(async (root) => {
    sys.mkdirSync(join(root, "site"));
    const marker = join(root, "site", "keep");
    sys.writeTextFileSync(marker, "original");
    const build = ["build", "--output-dir", "site", "--json"];
    const preview = await run(root, ...build, "--render", "--dry-run");
    assertEquals(preview.code, 0);
    assertEquals(JSON.parse(preview.out).page_count, 1);
    assertEquals(JSON.parse(preview.out).written_paths, []);
    assert(JSON.parse(preview.out).planned_paths.length > 0);
    const failed = await run(root, ...build, "--strict");
    assertEquals(failed.code, 1);
    assertEquals(JSON.parse(failed.out).preflight.errors[0].severity, "error");
    assertEquals(sys.readTextFileSync(marker), "original");
    assertEquals([...sys.readDirSync(join(root, "site"))].length, 1);
  }));

test("format, render, query and export previews leave files alone", () =>
  fixture(async (root) => {
    const page = join(root, "wiki", "Page.md");
    const before = sys.readTextFileSync(page);
    const preview = await run(root, "fmt", "--dry-run", "--json");
    assertEquals(preview.code, 0);
    assertEquals(JSON.parse(preview.out).stale_files.length, 1);
    for (const args of [
      ["render"],
      ["query", "ASK {}", "-o", "result"],
      ["export", "-o", "result"],
      ["graph", "list"],
      ["fix"],
      ["link"],
    ]) {
      const res = await run(
        root,
        ...args,
        "--json",
        ...(args[0] === "graph" ? [] : ["--dry-run"]),
      );
      assertEquals(res.code, 0, res.err);
      JSON.parse(res.out);
    }
    assertEquals(sys.readTextFileSync(page), before);
    assertEquals([...sys.readDirSync(root)].map((e) => e.name).sort(), [
      "wiki",
      "wiki.yml",
    ]);
  }));

test("source previews never change the configuration or create a cache", () =>
  fixture(async (root) => {
    const config = join(root, "wiki.yml");
    const before = sys.readTextFileSync(config);
    const install = await run(
      root,
      "i",
      "https://example.org/acme/data.git",
      "--dry-run",
      "--json",
    );
    assertEquals(install.code, 0, install.err);
    assertEquals(JSON.parse(install.out).sources[0].name, "data");
    assertEquals(sys.readTextFileSync(config), before);
    sys.writeTextFileSync(
      config,
      before +
        "sources:\n  - name: data\n    type: git\n    url: https://example.org/acme/data.git\n",
    );
    const declared = sys.readTextFileSync(config);
    assertEquals((await run(root, "remove", "data", "--dry-run")).code, 0);
    assertEquals(sys.readTextFileSync(config), declared);
    assertEquals(
      (await run(root, "update", "missing", "--strict", "--dry-run")).code,
      1,
    );
    assertEquals([...sys.readDirSync(root)].length, 2);
  }));

test("init previews an empty directory without creating files", async () => {
  const root = sys.makeTempDirSync({ prefix: "wiki-init-" });
  try {
    const result = await run(root, "init", "--git", "--dry-run", "--json");
    assertEquals(result.code, 0, result.err);
    assert(JSON.parse(result.out).message.includes("wiki.yml"));
    assertEquals([...sys.readDirSync(root)], []);
  } finally {
    sys.removeSync(root, { recursive: true });
  }
});

test("file edits preserve literal flag values and reject conflicting write flags", () =>
  fixture(async (root) => {
    const args = [
      "file",
      "new",
      "wiki/Test.md",
      "--body",
      "--quiet",
      "--json",
      "--dry-run",
    ];
    const result = await run(root, ...args);
    assertEquals(result.code, 0, result.err);
    assertEquals(JSON.parse(result.out).status, "dry_run");
    assertEquals((await run(root, ...args, "--apply")).code, 2);
    assertEquals([...sys.readDirSync(join(root, "wiki"))].length, 1);
  }));

test("strict file edits reject warnings before --apply, regardless of flag position", () =>
  fixture(async (root) => {
    const rejected = await run(
      root,
      "--json",
      "--strict",
      "file",
      "new",
      "wiki/Strict.md",
      "--body",
      "See [[NotHere]].",
      "--apply",
    );
    assertEquals(rejected.code, 1, rejected.err);
    assertEquals(JSON.parse(rejected.out).status, "rejected");
    assertEquals([...sys.readDirSync(join(root, "wiki"))].length, 1);
    assertEquals(
      await run(root, "--json", "--quiet", "file", "show", "wiki/Page.md"),
      { code: 0, out: "", err: "" },
    );
  }));

test("quiet formatting still writes, and does not hide a failing check", () =>
  fixture(async (root) => {
    const failed = await run(root, "fmt", "--check", "--quiet");
    assertEquals(failed.code, 1);
    assert(failed.err.includes("Page.md"));
    assertEquals(await run(root, "fmt", "--quiet"), {
      code: 0,
      out: "",
      err: "",
    });
    assertEquals((await run(root, "fmt", "--check")).code, 0);
  }));

test("strict Turtle warnings fail JSON checks and prevent build and edit writes", () =>
  fixture(async (root) => {
    sys.writeTextFileSync(
      join(root, "wiki", "Page.md"),
      "# Page\n\n```turtle\n:broken syntax !!!\n```\n",
    );
    const check = await run(root, "check", "--json", "--strict");
    assertEquals(check.code, 1, check.err);
    assertEquals(JSON.parse(check.out).ok, false);
    const build = await run(root, "build", "--strict", "--output-dir", "site");
    assertEquals(build.code, 1, build.err);
    assert(![...sys.readDirSync(root)].some((entry) => entry.name === "site"));
    const edit = await run(
      root,
      "file",
      "new",
      "wiki/New.md",
      "--body",
      "Hello",
      "--apply",
      "--strict",
      "--json",
    );
    assertEquals(edit.code, 1, edit.err);
    assertEquals(JSON.parse(edit.out).status, "rejected");
    assertEquals([...sys.readDirSync(join(root, "wiki"))].length, 1);
  }));

test("strict builds report failed SPARQL blocks before publishing", () =>
  fixture(async (root) => {
    const page = join(root, "wiki", "Page.md");
    const body =
      "# Page\n\n<!-- sparql:start -->\n```sparql\nINVALID QUERY\n```\n<!-- sparql:end -->\n";
    sys.writeTextFileSync(page, body);
    const result = await run(root, "build", "--render", "--strict", "--json");
    assertEquals(result.code, 1, result.err);
    assert(result.err.includes("Error rendering query in Page.md"), result.err);
    assertEquals(JSON.parse(result.out).ok, false);
    assertEquals(sys.readTextFileSync(page), body);
    assertEquals([...sys.readDirSync(root)].length, 2);
  }));

test("init --dry-run lists AGENTS.md only when init would write it", async () => {
  const root = sys.makeTempDirSync({ prefix: "wiki-init-" });
  const preview = async (...args: string[]) => {
    const result = await run(root, "init", "--dry-run", "--json", ...args);
    assertEquals(result.code, 0, result.err);
    const { message, planned_paths = [] } = JSON.parse(result.out);
    return {
      message: message.includes("AGENTS.md"),
      planned: planned_paths.includes(join(root, "AGENTS.md")),
    };
  };
  try {
    const template = ["--template", "wikipedia"];
    assertEquals(await preview(), { message: true, planned: true });
    assertEquals((await preview(...template)).message, true);
    const none = { message: false, planned: false };
    assertEquals(await preview("--no-agents"), none);
    assertEquals(await preview("--no-agents", ...template), none);
    assertEquals([...sys.readDirSync(root)], []);
    sys.writeTextFileSync(join(root, "AGENTS.md"), "Custom");
    assertEquals(await preview(), none);
    assertEquals(await preview(...template), none);
  } finally {
    sys.removeSync(root, { recursive: true });
  }
});

test("strict builds and edits report error finding codes", () =>
  fixture(async (root) => {
    const build = await run(root, "build", "--strict", "--json", "--dry-run");
    assertEquals(build.code, 1);
    assert(build.err.includes("[E111]"), build.err);
    assertEquals(JSON.parse(build.out).preflight.errors[0].findingCode, "E111");
    const args = ["file", "new", "wiki/New.md", "--body", "See [[Nope]]."];
    for (const [flags, severity, prefix] of [
      [[], "warning", "W2"],
      [["--strict"], "error", "E1"],
    ] as const) {
      const edit = await run(root, ...args, "--json", ...flags);
      const introduced = JSON.parse(edit.out).introduced;
      assert(introduced.length > 0);
      for (const issue of introduced) {
        assertEquals(issue.severity, severity);
        assert(issue.findingCode.startsWith(prefix), issue.findingCode);
      }
    }
  }));

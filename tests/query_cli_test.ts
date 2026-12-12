import * as sys from "../src/wiki/sys.ts";
import { test } from "node:test";
import { assertEquals } from "@std/assert";
import { fromFileUrl } from "@std/path";

const CLI_ENTRY = fromFileUrl(new URL("../src/wiki/cli.ts", import.meta.url));
const DECODER = new TextDecoder();

async function runQueryCli(args: readonly string[], cwd: string) {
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

test("query CLI handles JSON output, output files, and --jq", async () => {
  const root = sys.makeTempDirSync({ prefix: "wiki-query-cli-" });
  try {
    const wiki = `${root}/wiki`;
    sys.mkdirSync(wiki);
    sys.writeTextFileSync(
      `${root}/wiki.yml`,
      "wiki:\n  input: [wiki]\ngraph:\n  context:\n    people: https://schema.org/\n    'display name': https://example.org/\n    malformed: 'not an IRI'\n",
    );
    sys.writeTextFileSync(
      `${wiki}/Ada.md`,
      "---\ntype: schema:Person\npeople:name: Ada\n---\n# Ada\n",
    );
    const query =
      "SELECT ?name WHERE { ?person a schema:Person ; people:name ?name }";
    const outputPath = `${root}/results.json`;
    const output = await runQueryCli(
      [
        "-c",
        "wiki.yml",
        "query",
        "--no-inference",
        "--cache",
        query,
        "--format",
        "json",
        "-o",
        outputPath,
      ],
      root,
    );
    assertEquals(output.code, 0, output.stderr);
    assertEquals(output.stdout, `Written results to ${outputPath}\n`);
    const results = JSON.parse(sys.readTextFileSync(outputPath));
    assertEquals(results.results.bindings[0].name.value, "Ada");

    const filtered = await runQueryCli(
      [
        "-c",
        "wiki.yml",
        "query",
        "--no-inference",
        "--cache",
        "--jq",
        "results.bindings[].name.value",
        query,
      ],
      root,
    );
    assertEquals(filtered.code, 0, filtered.stderr);
    assertEquals(filtered.stdout, "Ada\n");

    const overridden = await runQueryCli(
      [
        "-c",
        "wiki.yml",
        "query",
        "--no-inference",
        "--jq",
        "results.bindings[].iri.value",
        "PREFIX people: <https://override.example/> SELECT (people:name AS ?iri) WHERE {}",
      ],
      root,
    );
    assertEquals(overridden.code, 0, overridden.stderr);
    assertEquals(overridden.stdout, "https://override.example/name\n");

    const filteredEmpty = await runQueryCli(
      [
        "-c",
        "wiki.yml",
        "query",
        "--no-inference",
        "--jq",
        "results.nonexistent",
        query,
      ],
      root,
    );
    assertEquals(filteredEmpty.code, 0, filteredEmpty.stderr);
    assertEquals(filteredEmpty.stdout, "\n");
    assertEquals(filteredEmpty.stderr, "");
  } finally {
    sys.removeSync(root, { recursive: true });
  }
});

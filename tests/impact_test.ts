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

test("impact follows RDF and Markdown references once at the shortest depth", async () => {
  const root = sys.makeTempDirSync({ prefix: "wiki-impact-" });
  try {
    sys.mkdirSync(join(root, "wiki"));
    sys.writeTextFileSync(join(root, "wiki.yml"), "wiki:\n  input: [wiki]\n");
    const pages = {
      A: "---\ntype: Thing\nid: https://example.org/a\n---\n# A\n\n[C](C.md)",
      B: "---\ntype: Thing\nschema:about:\n  '@id': https://example.org/a\n---\n# B",
      C: "# C\n\n[B](B.md) [D](D.md)",
      D: "# D\n\n[A](A.md) [Again](A.md)",
      E: "# E\n\n[C](C.md)",
      F: "# F\n\n`[A](A.md)`",
    };
    for (const [name, text] of Object.entries(pages))
      sys.writeTextFileSync(join(root, "wiki", name + ".md"), text + "\n");
    assertEquals(await run(root, "impact", "wiki/A.md"), {
      code: 0,
      err: "",
      out: "1\twiki/B.md\n1\twiki/D.md\n2\twiki/C.md\n3\twiki/E.md\n",
    });
    assertEquals(
      (await run(root, "impact", "A", "--depth", "1")).out,
      "1\twiki/B.md\n1\twiki/D.md\n",
    );
    assertEquals(
      JSON.parse((await run(root, "impact", "--depth=2", "A", "--json")).out),
      {
        path: "wiki/A.md",
        pages: [
          { route: "B", path: "wiki/B.md", depth: 1 },
          { route: "D", path: "wiki/D.md", depth: 1 },
          { route: "C", path: "wiki/C.md", depth: 2 },
        ],
      },
    );
    assertEquals((await run(root, "impact", "F")).out, "");
    for (const args of [
      [],
      ["Missing"],
      ["A", "B"],
      ["A", "--depth"],
      ["A", "--depth=0"],
      ["A", "--depth=1.5"],
      ["A", "--bad"],
    ]) {
      const result = await run(root, "impact", ...args);
      assertEquals(result.code, 2);
      assert(result.err.includes("Usage: wiki impact"));
    }
  } finally {
    sys.removeSync(root, { recursive: true });
  }
});

for (const [kind, metadata] of Object.entries({
  nested: "type: Thing\nabout: {type: Role, member: wiki:A}",
  fragment: "type: Thing\nabout: wiki:A#section",
  extension: "type: Thing\nabout: wiki:A.md",
  untyped: "about: wiki:A",
})) {
  test("impact follows " + kind + " metadata references", async () => {
    await checkReference("---\n" + metadata + "\n---\n# Source\n");
  });
}

test("impact attributes Turtle references to the containing page", async () => {
  await checkReference(
    "# Source\n\n```turtle\n<https://wiki.example.org/Subject> <urn:about> <https://wiki.example.org/A> .\n```\n",
  );
});

async function checkReference(source: string) {
  const root = sys.makeTempDirSync({ prefix: "wiki-impact-" });
  try {
    sys.mkdirSync(join(root, "wiki"));
    sys.writeTextFileSync(join(root, "wiki.yml"), "wiki:\n  input: [wiki]\n");
    const write = (name: string, text: string) =>
      sys.writeTextFileSync(join(root, "wiki", name + ".md"), text);
    write("A", "# A\n\n## Section\n");
    write("Subject", "# Subject\n");
    write("Source", source);
    assertEquals(await run(root, "impact", "A"), {
      code: 0,
      err: "",
      out: "1\twiki/Source.md\n",
    });
  } finally {
    sys.removeSync(root, { recursive: true });
  }
}

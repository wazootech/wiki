import { test } from "node:test";
import {
  assertEquals,
  assertRejects,
  assertStringIncludes,
  assertThrows,
} from "@std/assert";
import { dirname, join } from "@std/path";
import * as sys from "../src/wiki/sys.ts";
import { Config } from "../src/wiki/config.ts";
import { runCheck } from "../src/wiki/audit.ts";
import { EditUsageError } from "../src/wiki/edit.ts";
import { Wiki } from "../src/wiki/wiki.ts";
import { iterDocumentFiles } from "../src/wiki/paths.ts";
import { layerRules, RuleLoosened } from "../src/wiki/rule_layers.ts";
import { findingCode } from "../src/wiki/finding_codes.ts";

const original = {
  targetClass: "schema:Person",
  path: "schema:name",
  minCount: 1,
  in: ["Ada", "Bo"],
};
test("a named rule may only tighten", () => {
  const parent = layerRules(
    new Map(),
    { shapes: { name: original } },
    ".",
    ".",
  );
  for (const patch of [
    { severity: "warning" },
    { minCount: 0 },
    { in: ["Eve"] },
    { in: ["Ada", "Eve"] },
    { path: "schema:url" },
    { targetClass: "schema:Thing" },
  ]) {
    assertThrows(
      () => layerRules(parent, { shapes: { name: patch } }, ".", "."),
      RuleLoosened,
      "Cannot loosen rule name",
    );
  }
  for (const patch of [
    { in: null },
    { severity: "off" },
    { minCount: -1 },
    { in: [] },
    { unknown: true },
  ])
    assertThrows(() =>
      layerRules(parent, { shapes: { name: patch } }, ".", "."),
    );
  const child = layerRules(
    parent,
    { shapes: { name: { minCount: 2, in: ["Ada"] }, extra: original } },
    ".",
    ".",
  );
  assertEquals(child.size, 2);
  assertEquals(child.get("name")?.minCount, 2);
  assertEquals(parent.get("name")?.in, ["Ada", "Bo"]);
});

test("ordered packs and nested rules apply to full and scoped checks", async () => {
  const root = sys.makeTempDirSync();
  try {
    const folder = join(root, "wiki", "Team");
    sys.mkdirSync(join(folder, "Sub"), { recursive: true });
    const write = (file: string, body: string) =>
      sys.writeTextFileSync(join(root, file), body);
    write(
      "wiki.yml",
      "wiki: {input: [wiki]}\nrules: {packs: [base.rules, narrow.rules]}",
    );
    write(
      "base.rules",
      'name: Base\nshapes:\n  name: {targetClass: "schema:Person", path: "schema:name", in: [Ada, Bo, Eve], severity: warning}',
    );
    write("narrow.rules", "name: Narrow\nshapes: {name: {in: [Ada, Bo]}}");
    write(
      "wiki/Team/wiki.yml",
      "rules: {shapes: {name: {severity: error, in: [Ada]}}}",
    );
    const page = (name: string) =>
      "---\ntype: schema:Person\nschema:name: " + name + "\n---\n# Person\n";
    write("wiki/Other.md", page("Bo"));
    write("wiki/Warn.md", page("Eve"));
    write("wiki/Team/Sub/Page.md", page("Bo"));
    const config = Config.load(root);
    assertEquals(iterDocumentFiles(config).length, 3);
    const report = await runCheck(config);
    assertEquals(
      report.errors.map((issue) => issue.route),
      ["Team/Sub/Page"],
    );
    assertEquals(
      report.warnings.map((issue) => issue.route),
      ["Warn"],
    );
    const scoped = await runCheck(config, {
      filePaths: [join(folder, "Sub", "Page.md")],
    });
    assertEquals(
      scoped.errors[0]?.results?.[0]?.resultPath,
      "https://schema.org/name",
    );
    write("wiki/Team/wiki.yml", "rules: {shapes: {name: {in: [Eve]}}}");
    const invalid = await runCheck(config);
    assertEquals(invalid.errors[0]?.code, "rule_loosened");
    assertEquals(findingCode(invalid.errors[0]!.code, "error"), "E119");
    write("wiki/Team/wiki.yml", "rules: {packs: [../../../outside.rules]}");
    assertEquals((await runCheck(config)).errors[0]?.code, "rule_invalid");
  } finally {
    sys.removeSync(root, { recursive: true });
  }
});

test("pack order, empty folders and scoped checks preserve minimum counts", async () => {
  const root = sys.makeTempDirSync();
  try {
    const folder = join(root, "wiki", "Empty");
    sys.mkdirSync(folder, { recursive: true });
    const page = join(root, "wiki", "Person.md");
    sys.writeTextFileSync(page, "---\ntype: schema:Person\n---\n# Person\n");
    sys.writeTextFileSync(
      join(root, "base.rules"),
      'name: Base\nshapes: {email: {targetClass: "schema:Person", path: "schema:email", minCount: 1}}',
    );
    sys.writeTextFileSync(
      join(root, "strict.rules"),
      'name: Strict\nshapes: {email: {targetClass: "schema:Person", path: "schema:email", minCount: 2}}',
    );
    const config = (...packs: string[]) =>
      Config.forRoot(root, { rules: { packs } });
    const loose = await runCheck(config("strict.rules", "base.rules"));
    assertEquals(loose.errors[0]?.code, "rule_loosened");
    const strict = config("base.rules", "strict.rules");
    sys.writeTextFileSync(
      join(folder, "wiki.yml"),
      "rules: {shapes: {email: {minCount: 1}}}",
    );
    assertEquals((await runCheck(strict)).errors[0]?.code, "rule_loosened");
    const scoped = await runCheck(strict, { filePaths: [page] });
    assertEquals(
      scoped.errors[0]?.results?.[0]?.sourceConstraintComponent,
      "http://www.w3.org/ns/shacl#MinCountConstraintComponent",
    );
  } finally {
    sys.removeSync(root, { recursive: true });
  }
});

/** withWiki runs a test in a throwaway wiki whose root rule allows Ada and Bo. */
async function withWiki(
  body: (
    root: string,
    write: (file: string, text: string) => void,
    check: () => Promise<string[]>,
  ) => Promise<void>,
) {
  const root = sys.makeTempDirSync();
  const write = (file: string, text: string) => {
    const path = join(root, file);
    sys.mkdirSync(dirname(path), { recursive: true });
    sys.writeTextFileSync(path, text);
  };
  write("wiki.yml", "wiki: {input: [wiki]}\n" + ROOT_RULES);
  try {
    await body(root, write, async () =>
      (await runCheck(Config.load(root))).errors.map(
        (issue) => `${issue.code} ${issue.route ?? issue.message}`,
      ),
    );
  } finally {
    sys.removeSync(root, { recursive: true });
  }
}
const ROOT_RULES =
  'rules: {shapes: {name: {targetClass: "schema:Person", path: "schema:name", in: [Ada, Bo]}}}';
const ONLY_ADA = "rules: {shapes: {name: {in: [Ada]}}}";
const person = (name: string) =>
  `---\ntype: schema:Person\nschema:name: ${name}\n---\n# Person\n`;

test("wiki.yaml works like wiki.yml, and a folder may have only one", async () => {
  await withWiki(async (root, write, check) => {
    write("wiki/Team/Page.md", person("Bo"));
    assertEquals(await check(), []);
    write("wiki/Team/wiki.yaml", ONLY_ADA);
    assertEquals(iterDocumentFiles(Config.load(root)).length, 1);
    assertEquals(await check(), ["shacl_violation Team/Page"]);
    write("wiki/Team/wiki.yaml", "rules: {shapes: {name: {in: [Eve]}}}");
    assertStringIncludes((await check())[0]!, "rule_loosened ");
    write("wiki/Team/wiki.yml", ONLY_ADA);
    const [both] = await check();
    assertStringIncludes(both!, "rule_invalid ");
    assertStringIncludes(both!, "has both wiki.yml and wiki.yaml. Keep one.");
  });
});

test("a full config in a page folder fails until it is excluded", async () => {
  await withWiki(async (_root, write, check) => {
    write("wiki/Team/Page.md", person("Eve"));
    write("wiki/Team/wiki.yml", "wiki: {input: [.]}");
    const [invalid] = await check();
    assertStringIncludes(invalid!, "rule_invalid ");
    assertStringIncludes(invalid!, "wiki.exclude");
    write(
      "wiki.yml",
      "wiki: {input: [wiki], exclude: [wiki/Team/wiki.yml]}\n" + ROOT_RULES,
    );
    assertEquals(await check(), ["shacl_violation Team/Page"]);
  });
});

test("installed sources keep their own configs and follow the root rules", async () => {
  await withWiki(async (_root, write, check) => {
    const repo = ".wiki/sources/acm/repo";
    write("wiki.yml", `wiki: {input: [wiki, ${repo}]}\n${ROOT_RULES}`);
    write(repo + "/wiki.yml", "wiki: {input: [wiki]}");
    write(repo + "/wiki/Good.md", person("Bo"));
    write(repo + "/wiki/Bad.md", person("Eve"));
    assertEquals(await check(), ["shacl_violation wiki/Bad"]);
  });
});

test("rules outside the wiki root are refused, not ignored", async () => {
  await withWiki(async (root, write) => {
    write("inner/wiki.yml", "wiki: {input: [../wiki]}");
    write("wiki/Page.md", person("Bo"));
    const check = async () =>
      (await runCheck(Config.load(join(root, "inner")))).errors;
    assertEquals(await check(), []);
    write("wiki/wiki.yml", ONLY_ADA);
    const [refused] = await check();
    assertEquals(refused?.code, "rule_invalid");
    assertStringIncludes(refused!.message, "is outside the wiki root");
  });
});

test("a page with an unsafe name does not hide other violations", async () => {
  await withWiki(async (_root, write, check) => {
    write("wiki/A Page.md", person("Bo"));
    write("wiki/Zed.md", person("Eve"));
    const errors = await check();
    assertEquals(
      errors.map((error) => error.split(" ")[0]),
      ["shacl_system_error", "shacl_violation", "route_safety"],
    );
  });
});

test("a syntax error names the rules file or the pack", async () => {
  await withWiki(async (_root, write, check) => {
    write("wiki/Team/wiki.yml", "rules: [");
    assertStringIncludes((await check())[0]!, "wiki.yml: ");
    write("wiki/Team/wiki.yml", "rules: {packs: [bad.rules]}");
    write("wiki/Team/bad.rules", "name: [");
    assertStringIncludes((await check())[0]!, "wiki.yml: bad.rules: ");
  });
});

test("page edits refuse a rules file", async () => {
  await withWiki(async (root, write) => {
    for (const name of ["wiki.yml", "wiki.yaml"]) {
      write("wiki/Team/" + name, ONLY_ADA);
      const path = "wiki/Team/" + name;
      await assertRejects(
        () =>
          new Wiki(Config.load(root)).edit({ ops: [{ op: "delete", path }] }),
        EditUsageError,
        "configuration, not a page",
      );
    }
  });
});

test("a pack must be a named .rules file inside the wiki root", async () => {
  await withWiki(async (root, write) => {
    const pack = "name: Pack\nshapes: {name: {in: [Ada]}}";
    write("outside.rules", pack);
    write("inner/pack.rules", pack);
    write("inner/pack.yml", pack);
    write("inner/unnamed.rules", 'name: " "\nshapes: {name: {in: [Ada]}}');
    const inner = join(root, "inner");
    const parent = layerRules(
      new Map(),
      { shapes: { name: original } },
      inner,
      inner,
    );
    const load = (packs: unknown) =>
      layerRules(parent, { packs }, inner, inner);
    assertEquals(load(["pack.rules"]).get("name")?.in, ["Ada"]);
    for (const [packs, message] of [
      ["pack.rules", "expects a list"],
      [["pack.yml"], "relative .rules file"],
      [[join(inner, "pack.rules")], "relative .rules file"],
      [["../outside.rules"], "not in the subpath"],
      [["unnamed.rules"], "Missing pack name"],
    ] as const)
      assertThrows(() => load(packs), Error, message);
  });
});

test("only the root .wiki folder is skipped, and rules stand alone", async () => {
  await withWiki(async (_root, write, check) => {
    write("wiki/My.wiki/Page.md", person("Bo"));
    write("wiki/My.wiki/wiki.yml", ONLY_ADA);
    assertEquals(await check(), ["shacl_violation My.wiki/Page"]);
    write("wiki/My.wiki/wiki.yml", ONLY_ADA + "\nlint: {}");
    assertStringIncludes((await check())[0]!, "Expected only rules");
  });
});

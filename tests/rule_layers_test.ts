import { test } from "node:test";
import { assertEquals, assertStringIncludes, assertThrows } from "@std/assert";
import { join } from "@std/path";
import * as sys from "../src/wiki/sys.ts";
import { Config } from "../src/wiki/config.ts";
import { runCheck } from "../src/wiki/audit.ts";
import { iterDocumentFiles } from "../src/wiki/paths.ts";
import { layerRules } from "../src/wiki/rule_layers.ts";
import { RuleLoosened } from "../src/wiki/rule_tighten.ts";
import { withWiki } from "./support/rule_wiki.ts";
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
      ["pack.rules", "rules.packs must be a list"],
      [["pack.yml"], "relative .rules file"],
      [[join(inner, "pack.rules")], "relative .rules file"],
      [["../outside.rules"], "not in the subpath"],
      [["unnamed.rules"], "Missing pack name"],
    ] as const)
      assertThrows(() => load(packs), Error, message);
  });
});

test("a rule error names the field, the value and the limit", () => {
  const load = (shapes: unknown) => () =>
    layerRules(new Map(), { shapes }, ".", ".");
  const parent = load({ name: original })();
  const patch = (fields: unknown) => () =>
    layerRules(parent, { shapes: { name: fields } }, ".", ".");
  for (const [run, message] of [
    [load({ name: { path: "schema:name" } }), "shapes.name.targetClass must"],
    [load({ name: { ...original, path: 3 } }), "shapes.name.path must"],
    [load({ name: { ...original, minCount: 1.5 } }), "shapes.name.minCount"],
    [load({ name: { ...original, minCount: -1 } }), "shapes.name.minCount"],
    [load({ " ": original }), "A rule needs a name"],
    [load({ name: { ...original, severity: "off" } }), "shapes.name.severity"],
    [load({ name: { ...original, in: ["Ada", 7] } }), "shapes.name.in entry 2"],
    [load({ name: { ...original, in: [] } }), "shapes.name.in is empty"],
    [load({ name: { ...original, min: 1 } }), 'unknown field "min"'],
    [
      load({ name: { ...original, in: undefined, minCount: 0 } }),
      "shapes.name needs a positive minCount",
    ],
    [patch({ in: ["Eve"] }), 'in adds "Eve". Allowed: Ada, Bo'],
    [patch({ minCount: 0 }), "minCount must be at least 1"],
    [patch({ severity: "warning" }), "severity must stay error"],
    [patch({ path: "schema:url" }), "path must stay schema:name"],
    [patch({ targetClass: "a:B" }), "targetClass must stay schema:Person"],
  ] as const)
    assertStringIncludes(assertThrows(run, Error).message, message);
  for (const scalar of [new Date(0), null, "text", ["list"]])
    assertThrows(
      () => layerRules(new Map(), scalar, ".", "."),
      Error,
      "rules must be a mapping",
    );
});

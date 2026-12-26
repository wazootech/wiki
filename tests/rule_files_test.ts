import { test } from "node:test";
import { assertEquals, assertRejects, assertStringIncludes } from "@std/assert";
import { join } from "@std/path";
import * as sys from "../src/wiki/sys.ts";
import { runCheck } from "../src/wiki/audit.ts";
import { Config } from "../src/wiki/config.ts";
import { EditUsageError } from "../src/wiki/edit.ts";
import { iterDocumentFiles } from "../src/wiki/paths.ts";
import { Wiki } from "../src/wiki/wiki.ts";
import { ONLY_ADA, person, ROOT_RULES, withWiki } from "./support/rule_wiki.ts";
import { symlinksUnavailable } from "./support/symlink_support.ts";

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
    assertStringIncludes(both!, "has both wiki.yml and wiki.yaml. Keep one");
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
    for (const name of ["wiki.yml", "wiki.yaml", "WIKI.YML", "wiki.json"]) {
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

test("only the root .wiki folder is skipped, and rules stand alone", async () => {
  await withWiki(async (_root, write, check) => {
    write("wiki/My.wiki/Page.md", person("Bo"));
    write("wiki/My.wiki/wiki.yml", ONLY_ADA);
    assertEquals(await check(), ["shacl_violation My.wiki/Page"]);
    write("wiki/My.wiki/wiki.yml", ONLY_ADA + "\nlint: {}");
    assertStringIncludes((await check())[0]!, "Expected only rules");
  });
});

test("another spelling of a rules file is refused on every system", async () => {
  await withWiki(async (root, write, check) => {
    write("wiki/Team/Page.md", person("Bo"));
    for (const name of ["Wiki.yml", "WIKI.YAML", "wiki.toml", "wiki.json"]) {
      write("wiki/Team/" + name, ONLY_ADA);
      assertEquals(iterDocumentFiles(Config.load(root)).length, 1);
      const [refused] = await check();
      assertStringIncludes(refused!, "rule_invalid ");
      assertStringIncludes(refused!, name + " is not read as rules");
      sys.removeSync(join(root, "wiki/Team", name));
    }
    assertEquals(await check(), []);
  });
});

test("a config in a folder above the pages counts too", async () => {
  await withWiki(async (_root, write, check) => {
    write("wiki.yml", "wiki: {input: [a/b/wiki]}\n" + ROOT_RULES);
    write("a/b/wiki/Page.md", person("Bo"));
    write("a/wiki.yml", ONLY_ADA);
    assertEquals(await check(), ["shacl_violation Page"]);
    write("a/wiki.yml", "wiki: {input: [b]}");
    assertStringIncludes((await check())[0]!, "Expected only rules");
  });
});

test("rules beside a config with another name apply on top of it", async () => {
  await withWiki(async (root, write) => {
    write("site.yml", "wiki: {input: [wiki]}\n" + ROOT_RULES);
    write("wiki/Page.md", person("Bo"));
    const check = async () =>
      (await runCheck(Config.load(join(root, "site.yml")))).errors;
    // A full config is an alternative to site.yml, not a layer.
    assertEquals(await check(), []);
    write("wiki.yml", ONLY_ADA);
    assertEquals((await check())[0]?.route, "Page");
    write("wiki.yml", "rules: {shapes: {name: {in: [Eve]}}}");
    assertEquals((await check())[0]?.code, "rule_loosened");
    write("wiki.yaml", ONLY_ADA);
    assertStringIncludes((await check())[0]!.message, "Keep one");
  });
});

test("a bad rule in the root names the config file and the field", async () => {
  await withWiki(async (_root, write, check) => {
    write("wiki.yml", "rules: 2026-01-01");
    assertEquals(await check(), [
      "rule_invalid wiki.yml: rules must be a mapping",
    ]);
    write(
      "wiki.yml",
      "rules: {shapes: {role: {targetClass: 'nope:Person', path: 'schema:name', minCount: 1}}}",
    );
    assertStringIncludes(
      (await check())[0]!,
      'wiki.yml: shapes.role.targetClass needs a known prefix or an absolute IRI, not "nope:Person"',
    );
  });
});

test("a finding names the page, the value and what is allowed", async () => {
  await withWiki(async (root, write) => {
    write("wiki/Team/Page.md", person("Eve"));
    write(
      "wiki/Team/wiki.yml",
      "rules: {shapes: {url: {targetClass: 'schema:Person', path: 'schema:url', minCount: 2}}}",
    );
    const report = await runCheck(Config.load(root));
    assertEquals(report.errors.map((issue) => issue.message).sort(), [
      'In wiki/Team/Page.md: rule name does not allow "Eve" for schema:name. Allowed: Ada, Bo',
      "In wiki/Team/Page.md: rule url needs at least 2 of schema:url",
    ]);
  });
});

test("a move may not turn a warning into an error", async () => {
  await withWiki(async (root, write) => {
    write(
      "wiki.yml",
      "wiki: {input: [wiki]}\n" +
        ROOT_RULES.replace("in:", "severity: warning, in:"),
    );
    write("wiki/Team/wiki.yml", "rules: {shapes: {name: {severity: error}}}");
    write("wiki/Eve.md", person("Eve"));
    write("wiki/Team/Old.md", person("Eve"));
    const move = async (from: string, to: string) =>
      (await Wiki.load(root).edit({ ops: [{ op: "move", from, to }] })).status;
    assertEquals(await move("wiki/Eve.md", "wiki/Team/Eve.md"), "rejected");
    assertEquals(await move("wiki/Eve.md", "wiki/Eva.md"), "dry_run");
    assertEquals(await move("wiki/Team/Old.md", "wiki/Old.md"), "dry_run");
    assertEquals(await move("wiki/Team/Old.md", "wiki/Team/New.md"), "dry_run");
  });
});

test("a pack may come from an installed source", async () => {
  await withWiki(async (_root, write, check) => {
    const pack = ".wiki/sources/acm/repo/people.rules";
    write(pack, "name: People\nshapes: {name: {in: [Ada]}}");
    write("wiki/Team/Page.md", person("Bo"));
    write("wiki/Team/wiki.yml", `rules: {packs: [../../${pack}]}`);
    assertEquals(await check(), ["shacl_violation Team/Page"]);
  });
});

test(
  "a rules file may not be a link out of the wiki root",
  { skip: symlinksUnavailable() },
  async () => {
    await withWiki(async (root, write) => {
      write("outside.yml", ONLY_ADA);
      write("inner/wiki.yml", "wiki: {input: [wiki]}\n" + ROOT_RULES);
      write("inner/wiki/Page.md", person("Bo"));
      sys.symlinkSync(
        join(root, "outside.yml"),
        join(root, "inner/wiki/wiki.yml"),
      );
      const [refused] = (await runCheck(Config.load(join(root, "inner"))))
        .errors;
      assertEquals(refused?.code, "rule_invalid");
      assertStringIncludes(refused!.message, "not in the subpath");
    });
  },
);

test("a page edit may create a folder, and its rules apply", async () => {
  await withWiki(async (root, write) => {
    write("wiki/Team/wiki.yml", ONLY_ADA);
    const create = async (name: string) =>
      (
        await Wiki.load(root).edit({
          ops: [
            {
              op: "create",
              path: "wiki/Team/New/Page.md",
              content: person(name),
            },
          ],
        })
      ).status;
    assertEquals(await create("Ada"), "dry_run");
    assertEquals(await create("Bo"), "rejected");
  });
});

test("wiki.json is a main config in the root, and a finding fails the check", async () => {
  await withWiki(async (root, write) => {
    write("wiki.json", "{}");
    write("wiki/Plain.md", "# No metadata\n");
    write("wiki/Page.md", person("Bo"));
    assertEquals((await runCheck(Config.load(root))).ok, true);
    write("wiki/Page.md", person("Eve"));
    assertEquals((await runCheck(Config.load(root))).ok, false);
  });
});

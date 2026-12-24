import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { fromFileUrl } from "@std/path";
import jsonld from "jsonld";
import { Parser } from "n3";
import {
  NAMESPACE,
  readTerms,
  renderSchemaSite,
  schemaSite,
} from "../scripts/build_schema.ts";
import {
  renderWikiYaml,
  resolveInitOptions,
} from "../src/wiki/init_scaffold.ts";

const ROOT = fromFileUrl(new URL("../", import.meta.url));
const site = schemaSite();
const names = readTerms(new Parser().parse(site["wazoo.ttl"]!)).map(
  (term) => term.name,
);

/** Every `wazoo:` name in the text files under `directory`. */
function usedNames(directory: string): string[] {
  return readdirSync(join(ROOT, directory), { recursive: true })
    .map(String)
    .filter((path) => /\.(ts|md|ya?ml)$/.test(path))
    .flatMap((path) => [
      ...readFileSync(join(ROOT, directory, path), "utf8").matchAll(
        /\bwazoo:([A-Za-z]\w*)/g,
      ),
    ])
    .map((match) => match[1]!);
}

test("wiki init binds wazoo: to the published namespace", () => {
  const scaffold = renderWikiYaml(resolveInitOptions({ cwd: ROOT }));
  const template = readFileSync(
    join(ROOT, "src/wiki/templates/wiki.yml"),
    "utf8",
  );
  for (const yaml of [scaffold, template]) {
    assertEquals(yaml.match(/^ +wazoo: (.+?)\r?$/m)?.[1], NAMESPACE);
  }
});

test("every wazoo: term in the scaffold, the code and the docs is defined", () => {
  const used = new Set([...usedNames("src"), ...usedNames("docs")]);
  assert(used.has("layout") && used.has("synced_at"));
  assertEquals(
    [...used].filter((name) => !names.includes(name)),
    [],
  );
});

test("the page shows each term, and each term's IRI leads to it", () => {
  for (const name of names) {
    assertStringIncludes(site["index.html"]!, `<section id="${name}">`);
    assertStringIncludes(site["index.html"]!, `${NAMESPACE}${name}`);
    assertStringIncludes(site._redirects!, `/${name} /#${name} 303\n`);
  }
  assert(!/%\w+%/.test(site["index.html"]!));
});

test("the JSON-LD file and the JSON-LD in the page equal the Turtle", async () => {
  const canonical = async (input: object): Promise<string> =>
    await jsonld.canonize(input);
  const triples = new Parser()
    .parse(site["wazoo.ttl"]!)
    .map(({ subject, predicate, object }) => {
      const value =
        object.termType === "Literal"
          ? JSON.stringify(object.value)
          : `<${object.value}>`;
      return `<${subject.value}> <${predicate.value}> ${value} .\n`;
    })
    .sort()
    .join("");
  const embedded = site["index.html"]!.match(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
  )![1]!;
  for (const text of [site["wazoo.jsonld"]!, embedded]) {
    assertEquals(await canonical(JSON.parse(text) as object), triples);
  }
});

test("page text from the vocabulary is escaped", () => {
  const { "index.html": html } = renderSchemaSite(
    `<${NAMESPACE}x> <http://www.w3.org/2000/01/rdf-schema#comment> "</script><b>" .`,
    "%terms%%jsonld%",
  );
  assert(!html!.includes("</script>") && !html!.includes("<b>"));
});

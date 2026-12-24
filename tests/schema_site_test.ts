import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  assert,
  assertEquals,
  assertStringIncludes,
  assertThrows,
} from "@std/assert";
import { fromFileUrl } from "@std/path";
import jsonld from "jsonld";
import { Parser } from "n3";
import {
  checkPaths,
  renderSchemaSite,
  schemaSite,
} from "../scripts/build_schema.ts";
import { NAMESPACE, readVocabulary } from "../scripts/schema_vocabulary.ts";
import {
  renderWikiYaml,
  resolveInitOptions,
} from "../src/wiki/init_scaffold.ts";

const ROOT = fromFileUrl(new URL("../", import.meta.url));
const site = schemaSite();
const wiki = readVocabulary(NAMESPACE, site["wazoo.ttl"]!);
const names = wiki.terms.map(({ name }) => name);
const projects = Object.keys(site)
  .filter((path) => path.endsWith(".ttl") && path !== "wazoo.ttl")
  .map((path) => path.slice(0, -".ttl".length));
const vocabularies = [
  { page: "index.html", file: "wazoo", vocabulary: wiki },
  ...projects.map((name) => ({
    page: `${name}.html`,
    file: name,
    vocabulary: readVocabulary(NAMESPACE + name, site[`${name}.ttl`]!),
  })),
];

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

test("published IRIs never change", () => {
  const iris = vocabularies.flatMap(({ vocabulary }) =>
    vocabulary.terms.map(({ iri }) => iri),
  );
  const inNamespace = (namespace: string, terms: string) =>
    terms.split(" ").map((term) => namespace + term);
  for (const iri of [
    ...inNamespace(
      NAMESPACE,
      "jsonSchema layout visibility source source_run source_run_id synced_at",
    ),
    "https://wazoo.dev/ns/worlds#shapes",
    "https://wazoo.dev/ns/reasoner#derived",
    ...inNamespace(
      "https://wazoo.dev/identity#",
      "CanonicalEntity aliasUrn aliasUrnsJson observedIn embeddingJson metadataJson",
    ),
    ...inNamespace(
      "https://wazoo.dev/vocab#",
      "decision preference person project finding correction statement supersedesStatement recordedAt",
    ),
    ...inNamespace(
      "https://wazoo.dev/ns/agentic-web#",
      "Fact subject property value trust Action usesFact purpose",
    ),
  ]) {
    assert(iris.includes(iri), iri);
  }
});

test("each wiki term's IRI leads to its place on the root page", () => {
  for (const { iri, name } of wiki.terms) {
    assertEquals(iri, NAMESPACE + name);
    assertStringIncludes(site._redirects!, `/${name} /#${name} 303\n`);
  }
});

test("each vocabulary has a page with its terms, and links to its RDF", () => {
  for (const { page, file, vocabulary } of vocabularies) {
    const html = site[page]!;
    for (const { iri, name } of vocabulary.terms) {
      assertStringIncludes(html, `<section id="${name}">`);
      assertStringIncludes(html, iri);
    }
    assertStringIncludes(html, `<h1>${vocabulary.title}</h1>`);
    assertStringIncludes(html, `href="/${file}.ttl"`);
    assertStringIncludes(site._headers!, `\n/${file}.ttl\n`);
    assert(!/%\w+%/.test(html));
  }
});

test("the root page lists each project, and each project has a version", () => {
  assert(projects.length > 0);
  for (const { file, vocabulary } of vocabularies.slice(1)) {
    assertStringIncludes(site["index.html"]!, `<a href="/${file}">`);
    assert(/^\d+\.\d+\.\d+$/.test(vocabulary.version ?? ""), file);
    assert(vocabulary.source !== null, file);
  }
});

test("a wiki term and a project page can't share a path", () => {
  checkPaths(["layout"], ["worlds"]);
  assertThrows(() => checkPaths(["Worlds"], ["worlds"]));
  assertThrows(() => checkPaths(["wboard"], []));
  assertThrows(() => checkPaths([], ["synced"]));
  assertThrows(() => checkPaths([], ["Bad_Name"]));
});

test("the JSON-LD files and the JSON-LD in the pages equal the Turtle", async () => {
  const canonical = async (input: object): Promise<string> =>
    await jsonld.canonize(input);
  for (const { page, file } of vocabularies) {
    const triples = new Parser()
      .parse(site[`${file}.ttl`]!)
      .map(({ subject, predicate, object }) => {
        const value =
          object.termType === "Literal"
            ? JSON.stringify(object.value)
            : `<${object.value}>`;
        return `<${subject.value}> <${predicate.value}> ${value} .\n`;
      })
      .sort()
      .join("");
    const embedded = site[page]!.match(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
    )![1]!;
    for (const text of [site[`${file}.jsonld`]!, embedded]) {
      assertEquals(await canonical(JSON.parse(text) as object), triples);
    }
  }
});

test("page text from the vocabulary is escaped", () => {
  const text = '"</script><b>"';
  const { "index.html": html } = renderSchemaSite(
    {
      wazoo: `<${NAMESPACE}> <http://purl.org/dc/terms/title> ${text} ;
        <http://purl.org/dc/terms/description> ${text} .
        <${NAMESPACE}x> <http://www.w3.org/2000/01/rdf-schema#comment> ${text} .`,
    },
    "%title%%description%%terms%%jsonld%",
  );
  assert(!html!.includes("</script>") && !html!.includes("<b>"));
});

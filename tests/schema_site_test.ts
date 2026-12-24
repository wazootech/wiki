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
import { renderSchemaSite, schemaSite } from "../scripts/build_schema.ts";
import { checkPaths } from "../scripts/schema_routes.ts";
import type { SchemaIndex } from "../scripts/schema_types.ts";
import { missingNamespaces } from "../scripts/schema_scan.ts";
import { NAMESPACE, readVocabulary } from "../scripts/schema_vocabulary.ts";
import {
  renderWikiYaml,
  resolveInitOptions,
} from "../src/wiki/init_scaffold.ts";

const ROOT = fromFileUrl(new URL("../", import.meta.url));
const site = schemaSite();
const index = JSON.parse(
  readFileSync(join(ROOT, "schema/index.json"), "utf8"),
) as SchemaIndex;
const wiki = readVocabulary(NAMESPACE, site["wazoo.ttl"]!);
const names = wiki.terms.map(({ name }) => name);
const projects = readdirSync(join(ROOT, "schema"))
  .filter((path) => path.endsWith(".ttl") && path !== "wazoo.ttl")
  .map((path) => path.slice(0, -".ttl".length));
const vocabularies = [
  { page: "wiki.html", file: "wazoo", vocabulary: wiki },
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
      "Fact subject property value trust Action usesFact purpose FactShape ActionShape TrustedFactShape",
    ),
    ...inNamespace(
      "https://wazoo.dev/twins#",
      "Person Organization Commitment Deadline Task Thread Decision Event Opportunity Run Action Approval Procedure ProcedureStep " +
        "name label description status role org contact relationship orgType due owner nextAction channel participants lastMessage needsReply " +
        "decidedAt start end attendees kind stage agent task started ended outcome actor actionType target approvedBy approvalDecision at " +
        "source retrievedAt blame supersededBy supersedesStatement procedure stepIndex precondition expectedOutcome evidence question",
    ),
    ...inNamespace(
      "https://worlds.wazoo.dev/ns/memory#",
      "Claim FactClaim EventClaim PreferenceClaim RelationshipClaim PlanClaim claimSubject claimAction claimObject claimText claimWhen claimWhere status Active",
    ),
    ...inNamespace(
      "https://wazoo.dev/ns/frontiermemory#",
      "Trajectory trajId turn outcome OutcomePass OutcomeFail OutcomeUnknown speaker extractor",
    ),
    ...inNamespace(
      "https://demo.wazoo.dev/kgc2027#",
      "Product CompatibilityClaim CompatibilityClaimShape name maker displayOutput displayInput DisplayPort14 maxRefresh usbPorts subject object validUntil testReference",
    ),
    ...inNamespace("https://demo.wazoo.dev/", "Person Project role managedBy"),
    ...inNamespace(
      "https://kit.wazoo.dev/",
      "inDataset parent title completed orderIndex value createdAt",
    ),
    ...inNamespace(
      "urn:memsdk:",
      "content date supportingContext metadata group",
    ),
  ]) {
    assert(iris.includes(iri), iri);
  }
});

test("each wiki term's IRI leads to its place on the wiki page", () => {
  for (const { iri, name } of wiki.terms) {
    assertEquals(iri, NAMESPACE + name);
    assertStringIncludes(site._redirects!, `/${name} /wiki#${name} 303\n`);
    // The terms were on the root page before, so old links have /#<term>.
    assertStringIncludes(site["index.html"]!, `"${name}"`);
  }
  assertStringIncludes(site["index.html"]!, 'replace("/wiki" + location.hash)');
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

test("the index lists every vocabulary, with its terms counted", () => {
  const html = site["index.html"]!;
  const listed = Object.keys(index.vocabularies);
  assertEquals(
    listed.filter((name) => !index.vocabularies[name]!.external).sort(),
    ["wazoo", ...projects].sort(),
  );
  assertEquals(html.match(/<dt>Terms<\/dt>/g)?.length, listed.length);
  assertStringIncludes(html, `<title>${index.title}</title>`);
  assertStringIncludes(html, `og:title" content="${index.title}"`);
  for (const { page, file, vocabulary } of vocabularies) {
    const entry = html
      .split("<section>")
      .find((part) =>
        part.includes(`<a href="/${page.replace(".html", "")}">`),
      )!;
    const count = `${vocabulary.terms.length} term`;
    for (const text of [vocabulary.title, count, `/${file}.jsonld`]) {
      assertStringIncludes(entry, text);
    }
    for (const { comment } of vocabulary.terms) assert(!html.includes(comment));
    for (const namespace of vocabulary.namespaces) {
      assertStringIncludes(entry, namespace);
      assertStringIncludes(site["index.ttl"]!, `"${namespace}"`);
    }
  }
});

test("each project has a version, and only twins has no public source", () => {
  for (const { file, vocabulary } of vocabularies.slice(1)) {
    assert(/^\d+\.\d+\.\d+$/.test(vocabulary.version ?? ""), file);
    assertEquals(vocabulary.source === null, file === "twins", file);
  }
});

test("the scan finds namespaces that the site does not list", () => {
  const text = `<https://wazoo.dev/new#a> "https://x.wazoo.dev/" urn:wazoo:y:1
    <https://wazoo.dev/twins#Person> https://docs.wazoo.dev/page`;
  assertEquals(missingNamespaces(text, "https://wazoo.dev/twins#"), [
    "https://wazoo.dev/new#",
    "https://x.wazoo.dev/",
    "urn:wazoo:y:",
  ]);
});

test("a wiki term and a project page can't share a path", () => {
  checkPaths(["layout"], ["worlds"]);
  assertThrows(() => checkPaths(["Worlds"], ["worlds"]));
  assertThrows(() => checkPaths(["wboard"], []));
  assertThrows(() => checkPaths([], ["synced"]));
  assertThrows(() => checkPaths([], ["Bad_Name"]));
  assertThrows(() => checkPaths([], ["wiki"]));
});

test("the JSON-LD files and the JSON-LD in the pages equal the Turtle", async () => {
  const canonical = async (input: object): Promise<string> =>
    await jsonld.canonize(input);
  const pages = [...vocabularies, { page: "index.html", file: "index" }];
  for (const { page, file } of pages) {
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
  const { "wiki.html": html } = renderSchemaSite(
    {
      title: "",
      description: "",
      vocabularies: { wazoo: { page: "wiki", status: "stable" } },
    },
    {
      wazoo: `<${NAMESPACE}> <http://purl.org/dc/terms/title> ${text} ;
        <http://purl.org/dc/terms/description> ${text} .
        <${NAMESPACE}x> <http://www.w3.org/2000/01/rdf-schema#label> "x" ;
        <http://www.w3.org/2000/01/rdf-schema#comment> ${text} .`,
    },
    "%title%%description%%body%%jsonld%",
  );
  assert(!html!.includes("</script>") && !html!.includes("<b>"));
});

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
import { redirects } from "../scripts/schema_routes.ts";
import { missingNamespaces } from "../scripts/schema_scan.ts";
import {
  compact,
  NAMESPACE,
  readReplaced,
  readVocabulary,
} from "../scripts/schema_vocabulary.ts";
import {
  renderWikiYaml,
  resolveInitOptions,
} from "../src/wiki/init_scaffold.ts";
import { escapeHtml } from "../src/wiki/theme.ts";

const ROOT = fromFileUrl(new URL("../", import.meta.url));
const site = schemaSite();
const html = site["index.html"]!;
const { terms } = readVocabulary(site["wazoo.ttl"]!);
const replaced = readReplaced(site["replaced.ttl"]!);
const names = terms.map(({ name }) => name);

/** The standard terms that the site may name, each checked in its own vocabulary. */
const STANDARD = {
  schema:
    "Action AuthorizeAction ChooseAction Claim CompletedActionStatus Conversation CreativeWork DigitalDocument Event FailedActionStatus HowTo HowToStep Organization Person Product Project Question RejectAction TechArticle " +
    "about actionStatus additionalType affiliation agent attendee author citation codeRepository contactPoint contributor creativeWorkStatus dateCreated datePublished description endDate endTime expires identifier isPartOf jobTitle license manufacturer name object parentItem position result schemaVersion spatialCoverage startDate startTime temporalCoverage text value",
  dcterms: "date isReplacedBy replaces source",
  ical: "Vtodo due",
  pav: "retrievedOn",
  prov: "used wasDerivedFrom wasGeneratedBy",
  rdfs: "label",
};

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
  assert(used.has("layout") && used.has("visibility"));
  const known = [...terms, ...replaced].map(({ iri }) => iri);
  assertEquals(
    [...used].filter((name) => !known.includes(NAMESPACE + name)),
    [],
  );
});

test("the site still documents every IRI that it ever published", () => {
  const inNamespace = (namespace: string, terms: string) =>
    terms.split(" ").map((term) => namespace + term);
  const published = [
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
        "source retrievedAt blame supersededBy supersedesStatement procedure stepIndex precondition expectedOutcome evidence question consequence rationale",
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
  ];
  const known = [...terms, ...replaced].map(({ iri }) => iri);
  assertEquals(
    published.filter((iri) => !known.includes(iri)),
    [],
  );
  for (const { iri } of replaced) assertStringIncludes(html, iri);
});

test("a replacement is a term of ours or a known standard term", () => {
  const known = [
    ...names.map((name) => `wazoo:${name}`),
    ...Object.entries(STANDARD).flatMap(([prefix, list]) =>
      list.split(" ").map((name) => `${prefix}:${name}`),
    ),
  ];
  const replacements = replaced
    .flatMap(({ replacedBy }) => replacedBy ?? [])
    .map(compact);
  const shown = [...html.matchAll(/<a href="[^"]*">(\w+:\w+)<\/a>/g)].map(
    (match) => match[1]!,
  );
  assert(shown.length > replacements.length);
  assertEquals(
    [...replacements, ...shown].filter((name) => !known.includes(name)),
    [],
  );
});

test("schema.org terms have the https form", () => {
  for (const file of ["wazoo", "replaced"]) {
    assertStringIncludes(site[`${file}.ttl`]!, "<https://schema.org/>");
    for (const form of ["ttl", "jsonld"]) {
      assert(!site[`${file}.${form}`]!.includes("http://schema.org/"), file);
    }
  }
});

test("a term without a replacement says why", () => {
  for (const { iri, replacedBy, note } of replaced) {
    assert(replacedBy !== null || note !== null, iri);
  }
});

test("the page says which Worlds versions check the new shapes graph", () => {
  const graph = terms.find(({ name }) => name === "ShapesGraph")!;
  assertStringIncludes(graph.comment, "since 0.16.13");
  assertStringIncludes(graph.comment, "https://wazoo.dev/ns/worlds#shapes");
});

test("every older address leads to a place on the index page", () => {
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]!);
  assertEquals(ids.length, new Set(ids).size);
  const rules = new Map(
    site
      ._redirects!.trim()
      .split("\n")
      .map((rule) => rule.split(" ") as [string, string, string])
      .map(([from, to]) => [from, to]),
  );
  for (const [from, to] of rules) {
    const [file, id] = to.slice(1).split("#") as [string, string?];
    assert((file || "index.html") in site, from);
    assert(id === undefined || ids.includes(id), `${from} ${to}`);
  }
  for (const { iri } of replaced) {
    if (iri.startsWith(NAMESPACE)) {
      assert(rules.has("/" + iri.slice(NAMESPACE.length)), iri);
    }
  }
  for (const path of ["/twins", "/worlds.ttl", "/index.jsonld", "/wiki"]) {
    assert(rules.has(path), path);
  }
  for (const old of [
    { replaced: {}, projects: ["twins"] },
    { replaced: { twins: "old-wiki-twins" }, projects: [] },
  ]) {
    assertThrows(() => redirects({ terms: ["twins"], ...old }));
  }
});

test("every link within the index page leads to a place on it", () => {
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]!);
  const links = [...html.matchAll(/<a href="(?!https?:|\/)([^"]*)"/g)];
  assert(links.length > terms.length);
  for (const [, href] of links) {
    assert(href!.startsWith("#") && ids.includes(href!.slice(1)), href);
  }
});

test("every term has a page at its IRI, and a place on the index page", () => {
  for (const { name, iri, comment } of terms) {
    const page = site[`${name}.html`]!;
    assertStringIncludes(page, `<link rel="canonical" href="${iri}" />`);
    assertStringIncludes(page, `<h1>wazoo:${name}</h1>`);
    assertStringIncludes(page, `<p>${escapeHtml(comment)}</p>`);
    assert(!/%\w+%/.test(page), name);
    assertStringIncludes(html, `<section id="${name}">`);
    for (const [, path] of page.matchAll(/ href="\/([^"#]+)"/g)) {
      assert(path! in site || `${path}.html` in site, `${name}: /${path}`);
    }
  }
});

test("the page of a class links to its kinds", () => {
  assertStringIncludes(
    site["Memory.html"]!,
    '<dt>Kinds</dt><dd><a href="/PreferenceMemory">wazoo:PreferenceMemory</a>, ',
  );
});

test("the page of a term says what kind of term it is", () => {
  for (const [name, kind] of [
    ["Memory", "Class"],
    ["status", "Property"],
    ["ShapesGraph", "Named graph"],
  ]) {
    assertStringIncludes(site[`${name}.html`]!, `<small>${kind}</small>`);
  }
});

test("the page of a class describes its properties", () => {
  const deadline = site["Deadline.html"]!;
  assertStringIncludes(deadline, "<dd>What happens if a deadline is missed.");
  assertStringIncludes(deadline, "<dd>The date when it is due.</dd>");
  // A kind of memory has the properties of every memory.
  assertStringIncludes(
    site["PlanMemory.html"]!,
    '<dt><a href="/extractor">wazoo:extractor</a> (xsd:string)</dt>',
  );
  assert(!site["status.html"]!.includes("<h2>Properties</h2>"));
});

test("the page of a term lists exactly the older terms that it replaces", () => {
  const listed = terms.flatMap(({ name, iri }) =>
    [
      ...site[`${name}.html`]!.matchAll(/<a href="\/#(old-[^"]+)">([^<]+)</g),
    ].map(([, id, old]) => {
      assertStringIncludes(html, `<dt id="${id}">`);
      return `${old} ${iri}`;
    }),
  );
  const expected = replaced
    .filter(({ replacedBy }) => replacedBy?.startsWith(NAMESPACE))
    .map(({ iri, replacedBy }) => `${iri} ${replacedBy}`);
  assertEquals(listed.sort(), expected.sort());
});

test("the page of a property links to the classes that use it", () => {
  assertStringIncludes(
    site["expectedOutcome.html"]!,
    '<dt>Used on</dt><dd><a href="https://schema.org/HowToStep">schema:HowToStep</a></dd>',
  );
  assertStringIncludes(
    site["consequence.html"]!,
    '<dt>Used on</dt><dd><a href="/Deadline">wazoo:Deadline</a></dd>',
  );
});

test("the JSON-LD in the page of a term is about that term", () => {
  for (const { name, iri } of terms) {
    const [, json] = site[`${name}.html`]!.match(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
    )!;
    const { "@graph": graph } = JSON.parse(json!) as {
      "@graph": { "@id": string }[];
    };
    assertEquals(
      graph.map((node) => node["@id"]),
      [iri],
    );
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

test("the JSON-LD files and the JSON-LD in the page equal the Turtle", async () => {
  const embedded = html.match(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
  )![1]!;
  for (const [turtle, json] of [
    ["wazoo.ttl", site["wazoo.jsonld"]!],
    ["wazoo.ttl", embedded],
    ["replaced.ttl", site["replaced.jsonld"]!],
  ] as const) {
    const triples = new Parser()
      .parse(site[turtle]!)
      .map(({ subject, predicate, object }) => {
        const value =
          object.termType === "Literal"
            ? JSON.stringify(object.value)
            : `<${object.value}>`;
        return `<${subject.value}> <${predicate.value}> ${value} .\n`;
      })
      .sort()
      .join("");
    assertEquals(await jsonld.canonize(JSON.parse(json) as object), triples);
  }
});

/** Renders the index page and the term page of a site with one term. */
function renderTerm(name: string, comment: string): string[] {
  const wazoo = `@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
    <${NAMESPACE}> <http://purl.org/dc/terms/title> ${comment} ;
      <http://purl.org/dc/terms/description> ${comment} ;
      <http://www.w3.org/2002/07/owl#versionInfo> "1" .
    <${NAMESPACE}${name}> a rdfs:Class ;
      rdfs:label "x" ; rdfs:comment ${comment} .`;
  const info = {
    groups: { A: name },
    classes: {},
    standard: {},
    projects: {},
    identifiers: {},
  };
  const template = "%title%%description%%groups%%jsonld%";
  const termTemplate = "%title%%name%%comment%%facts%%jsonld%";
  const files = renderSchemaSite({
    wazoo,
    replaced: "",
    info,
    template,
    termTemplate,
    style: "",
  });
  return [files["index.html"]!, files[`${name}.html`]!];
}

test("page text from the vocabulary is escaped", () => {
  for (const page of renderTerm("Thing", '"</script><b>"')) {
    assert(!page.includes("</script>") && !page.includes("<b>"));
  }
});

test("a class must start with a capital letter, and have no underscore", () => {
  assertThrows(() => renderTerm("thing", '"x"'), Error, "Wrong capitals");
  assertThrows(() => renderTerm("A_thing", '"x"'), Error, "Wrong capitals");
});

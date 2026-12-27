/** Tests of the page that each term has at https://schema.wazoo.dev/<term>. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { fromFileUrl } from "@std/path";
import { Parser } from "n3";
import { schemaSite } from "../scripts/build_schema.ts";
import {
  compact,
  NAMESPACE,
  readReplaced,
  readVocabulary,
} from "../scripts/schema_vocabulary.ts";
import { escapeHtml } from "../src/wiki/theme.ts";

const ROOT = fromFileUrl(new URL("../", import.meta.url));
const site = schemaSite();
const html = site["index.html"]!;
const { terms } = readVocabulary(site["wazoo.ttl"]!);
const replaced = readReplaced(site["replaced.ttl"]!);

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

test("every property says what values it has", () => {
  assertEquals(
    terms.filter(
      ({ kind, ranges }) => (kind === "Property") !== ranges.length > 0,
    ),
    [],
  );
  assertStringIncludes(
    site["owner.html"]!,
    "<dt>Value</dt><dd>schema:Person or schema:Organization or xsd:string</dd>",
  );
});

test("the page of a term has the example named after it, or one that uses it", () => {
  assertStringIncludes(site["Memory.html"]!, "ex:memory-1 a wazoo:Memory ;");
  assertStringIncludes(site["trust.html"]!, "wazoo:trust &quot;verified&quot;");
  assertStringIncludes(site["layout.html"]!, "\nwazoo:layout: layouts/");
});

test("the examples use known terms, with the values and classes we document", () => {
  const { classes } = JSON.parse(
    readFileSync(join(ROOT, "schema/site.json"), "utf8"),
  ) as { classes: Record<string, string> };
  const folder = join(ROOT, "schema/examples");
  const files = readdirSync(folder).filter((file) => !file.endsWith(".md"));
  for (const file of files) {
    const quads = new Parser().parse(readFileSync(join(folder, file), "utf8"));
    for (const { subject, predicate, object } of quads) {
      const name = compact(predicate.value);
      const where = `${file}: ${name}`;
      for (const { value } of [subject, predicate, object]) {
        if (value.startsWith(NAMESPACE)) {
          assert(
            terms.some(({ iri }) => iri === value),
            `${file}: ${value}`,
          );
        }
      }
      const term = terms.find(({ iri }) => iri === predicate.value);
      if (term !== undefined) {
        const matches = term.ranges.some((range) =>
          object.termType === "Literal"
            ? object.datatype.value === range
            : !range.startsWith("http://www.w3.org/2001/XMLSchema#"),
        );
        assert(matches, where);
      }
      const documented = quads
        .filter((quad) => quad.subject.equals(subject))
        .filter((quad) => compact(quad.predicate.value) === "rdf:type")
        .flatMap((quad) => {
          const parent = terms.find(({ iri }) => iri === quad.object.value);
          return [
            classes[compact(quad.object.value)],
            classes[compact(parent?.parent ?? "")],
          ];
        })
        .filter((names) => names !== undefined)
        .flatMap((names) => names.split(" "));
      if (documented.length > 0 && name !== "rdf:type") {
        assert(documented.includes(name), where);
      }
    }
  }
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

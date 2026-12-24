/**
 * Builds https://schema.wazoo.dev/ from `schema/wazoo.ttl`: the page, the RDF
 * files, and a redirect from each term's IRI to its place on the page.
 *
 *     bun scripts/build_schema.ts    # writes schema/_site/
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fromFileUrl, join } from "@std/path";
import { Parser, type Quad, type Term } from "n3";
import { escapeHtml } from "../src/wiki/theme.ts";

/** The namespace that `wiki init` binds to the `wazoo:` prefix. */
export const NAMESPACE = "https://schema.wazoo.dev/";

const SOURCE = new URL("../schema/wazoo.ttl", import.meta.url);
const OUTPUT = new URL("../schema/_site/", import.meta.url);
const RDFS = "http://www.w3.org/2000/01/rdf-schema#";
const XSD = "http://www.w3.org/2001/XMLSchema#";

/** Prefixes for the JSON-LD context and for IRIs shown on the page. */
const PREFIXES: Readonly<Record<string, string>> = {
  dcterms: "http://purl.org/dc/terms/",
  owl: "http://www.w3.org/2002/07/owl#",
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: RDFS,
  wazoo: NAMESPACE,
  xsd: XSD,
};

/**
 * IRIs outside the vocabulary that still lead somewhere useful. The issue that
 * asked for this page shortened `synced_at` to `synced`.
 */
const EXTRA_REDIRECTS: Readonly<Record<string, string>> = {
  synced: "synced_at",
};

/** One property, as the page shows it. */
export interface SchemaTerm {
  /** The part of the IRI after the namespace. */
  readonly name: string;
  readonly comment: string;
  readonly range: string | null;
  readonly seeAlso: string | null;
}

/** The files of the site, by path. */
export type SchemaSite = Readonly<Record<string, string>>;

function compact(iri: string): string {
  for (const [prefix, namespace] of Object.entries(PREFIXES)) {
    if (iri.startsWith(namespace) && iri !== namespace) {
      return `${prefix}:${iri.slice(namespace.length)}`;
    }
  }
  return iri;
}

/** The terms of the vocabulary, in the order the Turtle file has them. */
export function readTerms(quads: readonly Quad[]): SchemaTerm[] {
  const value = (iri: string, predicate: string): string | null =>
    quads.find(
      (quad) =>
        quad.subject.value === iri && quad.predicate.value === RDFS + predicate,
    )?.object.value ?? null;
  const iris = new Set(quads.map((quad) => quad.subject.value));
  iris.delete(NAMESPACE);
  return [...iris].map((iri) => {
    const comment = value(iri, "comment");
    if (!iri.startsWith(NAMESPACE) || comment === null) {
      throw new Error(`${iri} needs the ${NAMESPACE} namespace and a comment`);
    }
    return {
      name: iri.slice(NAMESPACE.length),
      comment,
      range: value(iri, "range"),
      seeAlso: value(iri, "seeAlso"),
    };
  });
}

function jsonLdValue(term: Term): unknown {
  if (term.termType !== "Literal") return { "@id": compact(term.value) };
  if (term.language || term.datatype.value !== `${XSD}string`) {
    throw new Error(`Only plain strings are supported: ${term.value}`);
  }
  return term.value;
}

function toJsonLd(quads: readonly Quad[]): string {
  const nodes = new Map<string, Record<string, unknown>>();
  for (const { subject, predicate, object } of quads) {
    const node = nodes.get(subject.value) ?? { "@id": subject.value };
    nodes.set(subject.value, node);
    const isType = predicate.value === `${PREFIXES.rdf}type`;
    const key = isType ? "@type" : compact(predicate.value);
    if (key in node) throw new Error(`${subject.value} repeats ${key}`);
    node[key] = isType ? compact(object.value) : jsonLdValue(object);
  }
  const document = { "@context": PREFIXES, "@graph": [...nodes.values()] };
  return JSON.stringify(document, null, 2) + "\n";
}

function termHtml(term: SchemaTerm): string {
  const iri = escapeHtml(NAMESPACE + term.name);
  const facts = [`<dt>IRI</dt><dd><a href="${iri}">${iri}</a></dd>`];
  if (term.range !== null) {
    facts.push(`<dt>Value</dt><dd>${escapeHtml(compact(term.range))}</dd>`);
  }
  if (term.seeAlso !== null) {
    const url = escapeHtml(term.seeAlso);
    facts.push(`<dt>Guide</dt><dd><a href="${url}">${url}</a></dd>`);
  }
  return `    <section id="${escapeHtml(term.name)}">
      <h2>wazoo:${escapeHtml(term.name)}</h2>
      <p>${escapeHtml(term.comment)}</p>
      <dl>${facts.join("")}</dl>
    </section>`;
}

/** Every file of the site, from the Turtle source and the page template. */
export function renderSchemaSite(turtle: string, template: string): SchemaSite {
  const quads = new Parser().parse(turtle);
  const terms = readTerms(quads);
  const jsonLd = toJsonLd(quads);
  const redirects = [
    ...terms.map(({ name }) => [name, name]),
    ...Object.entries(EXTRA_REDIRECTS),
  ];
  const slots: Readonly<Record<string, string>> = {
    "%terms%": terms.map(termHtml).join("\n"),
    // `<` could otherwise end the script element early.
    "%jsonld%": jsonLd.trim().replaceAll("<", "\\u003c"),
  };
  return {
    "index.html": template.replace(/%\w+%/g, (slot) => slots[slot] ?? slot),
    "wazoo.ttl": turtle,
    "wazoo.jsonld": jsonLd,
    _redirects: redirects
      .map(([from, to]) => `/${from} /#${to} 303\n`)
      .join(""),
  };
}

/** The site made from the files in `schema/`. */
export function schemaSite(): SchemaSite {
  const read = (path: string) =>
    readFileSync(new URL(path, SOURCE), "utf8").replaceAll("\r\n", "\n");
  return {
    ...renderSchemaSite(read("wazoo.ttl"), read("page.html")),
    _headers: read("_headers"),
  };
}

if (import.meta.main) {
  const output = fromFileUrl(OUTPUT);
  rmSync(output, { recursive: true, force: true });
  mkdirSync(output, { recursive: true });
  for (const [path, content] of Object.entries(schemaSite())) {
    writeFileSync(join(output, path), content);
  }
  console.log(`wrote ${output}`);
}

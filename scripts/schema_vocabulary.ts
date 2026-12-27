/**
 * Reads the Turtle files of https://schema.wazoo.dev/, and writes them as
 * JSON-LD. `scripts/build_schema.ts` makes the site from them.
 */
import { Parser, type Quad, type Term } from "n3";

/** The namespace that `wiki init` binds to the `wazoo:` prefix. */
export const NAMESPACE = "https://schema.wazoo.dev/";

/** The prefixes for the JSON-LD context and for IRIs shown on the page. */
export const PREFIXES = {
  dcterms: "http://purl.org/dc/terms/",
  ical: "http://www.w3.org/2002/12/cal/ical#",
  owl: "http://www.w3.org/2002/07/owl#",
  pav: "http://purl.org/pav/",
  prov: "http://www.w3.org/ns/prov#",
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  schema: "https://schema.org/",
  skos: "http://www.w3.org/2004/02/skos/core#",
  wazoo: NAMESPACE,
  xsd: "http://www.w3.org/2001/XMLSchema#",
} as const;

/** One term of the vocabulary, as the page shows it. */
export interface SchemaTerm {
  readonly iri: string;
  /** The part of the IRI after the namespace: the term's place on the page. */
  readonly name: string;
  readonly comment: string;
  readonly kind: "Class" | "Property" | "Named graph";
  readonly parent: string | null;
  readonly range: string | null;
  readonly seeAlso: string | null;
}

/** A term that a project used before the shared vocabulary. */
export interface ReplacedTerm {
  readonly iri: string;
  readonly name: string;
  readonly comment: string;
  /** The project's old page, without the namespace. The wiki's is "". */
  readonly project: string;
  readonly replacedBy: string | null;
  readonly note: string | null;
}

/** The vocabulary itself: its terms, and what the page says about it. */
export interface Vocabulary {
  readonly title: string;
  readonly description: string;
  readonly version: string;
  readonly terms: readonly SchemaTerm[];
}

/** Shortens an IRI with one of the known prefixes. */
export function compact(iri: string): string {
  for (const [prefix, namespace] of Object.entries(PREFIXES)) {
    const name = iri.slice(namespace.length);
    if (iri.startsWith(namespace) && /^\w+$/.test(name)) {
      return `${prefix}:${name}`;
    }
  }
  return iri;
}

function jsonLdValue(term: Term): unknown {
  if (term.termType !== "Literal") return { "@id": compact(term.value) };
  if (term.language || term.datatype.value !== `${PREFIXES.xsd}string`) {
    throw new Error(`Only plain strings are supported: ${term.value}`);
  }
  return term.value;
}

/** Writes the triples of a Turtle file without blank nodes as JSON-LD. */
export function toJsonLd(quads: readonly Quad[]): string {
  const nodes = new Map<string, Record<string, unknown>>();
  for (const { subject, predicate, object } of quads) {
    const node = nodes.get(subject.value) ?? { "@id": subject.value };
    nodes.set(subject.value, node);
    const isType = predicate.value === `${PREFIXES.rdf}type`;
    const key = isType ? "@type" : compact(predicate.value);
    const value = isType ? compact(object.value) : jsonLdValue(object);
    node[key] = key in node ? [node[key], value].flat() : value;
  }
  const document = { "@context": PREFIXES, "@graph": [...nodes.values()] };
  return JSON.stringify(document, null, 2) + "\n";
}

function reader(turtle: string) {
  const quads = new Parser().parse(turtle);
  const value = (subject: string, predicate: string): string | null =>
    quads.find(
      (quad) =>
        quad.subject.value === subject && quad.predicate.value === predicate,
    )?.object.value ?? null;
  const required = (subject: string, predicate: string): string => {
    const found = value(subject, predicate);
    if (found === null) throw new Error(`${subject} has no ${predicate}`);
    return found;
  };
  const iris = [...new Set(quads.map((quad) => quad.subject.value))];
  return { value, required, iris };
}

function kindOf(type: string): SchemaTerm["kind"] {
  if (type === `${PREFIXES.rdf}Property`) return "Property";
  if (type === `${PREFIXES.rdfs}Class`) return "Class";
  if (type === "http://www.w3.org/2004/03/trix/rdfg-1/Graph") {
    return "Named graph";
  }
  throw new Error(`Unknown type: ${type}`);
}

/** Reads `schema/wazoo.ttl`. */
export function readVocabulary(turtle: string): Vocabulary {
  const { value, required, iris } = reader(turtle);
  const { dcterms, owl, rdf, rdfs } = PREFIXES;
  const terms = iris
    .filter((iri) => iri !== NAMESPACE)
    .map((iri) => {
      if (!iri.startsWith(NAMESPACE)) throw new Error(`Not ours: ${iri}`);
      required(iri, `${rdfs}label`);
      return {
        iri,
        name: iri.slice(NAMESPACE.length),
        comment: required(iri, `${rdfs}comment`),
        kind: kindOf(required(iri, `${rdf}type`)),
        parent: value(iri, `${rdfs}subClassOf`),
        range: value(iri, `${rdfs}range`),
        seeAlso: value(iri, `${rdfs}seeAlso`),
      };
    });
  const bad = terms.find(
    ({ name, kind }) =>
      !(
        kind === "Property" ? /^[a-z][A-Za-z0-9]*$/ : /^[A-Z][A-Za-z0-9]*$/
      ).test(name),
  );
  if (bad !== undefined) throw new Error(`Wrong capitals: ${bad.name}`);
  return {
    title: required(NAMESPACE, `${dcterms}title`),
    description: required(NAMESPACE, `${dcterms}description`),
    version: required(NAMESPACE, `${owl}versionInfo`),
    terms,
  };
}

/** Reads `schema/replaced.ttl`. */
export function readReplaced(turtle: string): readonly ReplacedTerm[] {
  const { value, required, iris } = reader(turtle);
  const { dcterms, rdfs, skos } = PREFIXES;
  return iris.map((iri) => ({
    iri,
    name: iri.match(/[^/#:]*$/)![0],
    comment: required(iri, `${rdfs}comment`),
    project: required(iri, `${rdfs}isDefinedBy`)
      .replace("https://linked-markdown.wazoo.dev/ns", "linked-markdown")
      .replace(NAMESPACE, ""),
    replacedBy: value(iri, `${dcterms}isReplacedBy`),
    note: value(iri, `${skos}changeNote`),
  }));
}

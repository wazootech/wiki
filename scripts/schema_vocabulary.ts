/**
 * Reads a vocabulary of https://schema.wazoo.dev/ from Turtle, and writes it as
 * JSON-LD. `scripts/build_schema.ts` makes the site from it.
 */
import { Parser, type Quad, type Term } from "n3";

/** The namespace that `wiki init` binds to the `wazoo:` prefix. */
export const NAMESPACE = "https://schema.wazoo.dev/";

const RDFS = "http://www.w3.org/2000/01/rdf-schema#";
const DCTERMS = "http://purl.org/dc/terms/";
const OWL = "http://www.w3.org/2002/07/owl#";
const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const XSD = "http://www.w3.org/2001/XMLSchema#";

/** Prefixes for the JSON-LD context and for IRIs shown on the page. */
const PREFIXES: Readonly<Record<string, string>> = {
  dcat: "http://www.w3.org/ns/dcat#",
  dcterms: DCTERMS,
  owl: OWL,
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: RDFS,
  schema: "https://schema.org/",
  void: "http://rdfs.org/ns/void#",
  wazoo: NAMESPACE,
  xsd: XSD,
};

/** One term, as the page shows it. */
export interface SchemaTerm {
  readonly iri: string;
  /** The part of the IRI after the namespace: the term's place on the page. */
  readonly name: string;
  readonly label: string;
  readonly comment: string;
  readonly range: string | null;
  readonly seeAlso: string | null;
}

/** One vocabulary: the wiki terms, or the terms of one project. */
export interface Vocabulary {
  /** The IRI of the vocabulary, which is also the address of its page. */
  readonly iri: string;
  readonly title: string;
  readonly description: string;
  readonly version: string | null;
  readonly source: string | null;
  /** What the IRIs of the terms start with. */
  readonly namespaces: readonly string[];
  readonly terms: readonly SchemaTerm[];
  readonly turtle: string;
  readonly jsonLd: string;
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
  if (term.language || term.datatype.value !== `${XSD}string`) {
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
    const isType = predicate.value === RDF_TYPE;
    const key = isType ? "@type" : compact(predicate.value);
    const value = isType ? compact(object.value) : jsonLdValue(object);
    node[key] = key in node ? [node[key], value].flat() : value;
  }
  const document = { "@context": PREFIXES, "@graph": [...nodes.values()] };
  return JSON.stringify(document, null, 2) + "\n";
}

/** Reads the vocabulary `iri` from Turtle that describes it and its terms. */
export function readVocabulary(iri: string, turtle: string): Vocabulary {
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
  const iris = new Set(quads.map((quad) => quad.subject.value));
  iris.delete(iri);
  const terms = [...iris].map((term) => ({
    iri: term,
    name: term.match(/[^/#:]*$/)![0],
    label: required(term, `${RDFS}label`),
    comment: required(term, `${RDFS}comment`),
    range: value(term, `${RDFS}range`),
    seeAlso: value(term, `${RDFS}seeAlso`),
  }));
  const names = terms.map(({ name }) => name);
  if (new Set(names).size < names.length || !names.every(Boolean)) {
    throw new Error(`${iri} needs one name for each term: ${names.join(", ")}`);
  }
  return {
    iri,
    title: required(iri, `${DCTERMS}title`),
    description: required(iri, `${DCTERMS}description`),
    version: value(iri, `${OWL}versionInfo`),
    source: value(iri, `${DCTERMS}source`),
    namespaces: [
      ...new Set(terms.map((term) => term.iri.slice(0, -term.name.length))),
    ],
    terms,
    turtle,
    jsonLd: toJsonLd(quads),
  };
}

/** Writes the Turtle files of https://schema.wazoo.dev/ as JSON-LD. */
import type { Quad, Term } from "n3";
import { compact, PREFIXES } from "./schema_vocabulary.ts";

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

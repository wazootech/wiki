import type { Config } from "./config.ts";
import type { Rule } from "./rule_tighten.ts";
import {
  RdfGraph,
  namedNode,
  blankNode,
  literal,
  XSD_INTEGER,
  RDF_TYPE,
  RDF_FIRST,
  RDF_REST,
  RDF_NIL,
} from "./rdf.ts";

const sh = (name: string) => namedNode("http://www.w3.org/ns/shacl#" + name);

function term(value: string, label: string, config: Config) {
  const colon = value.indexOf(":");
  const namespace = config.namespaces.get(value.slice(0, colon));
  if (colon > 0 && namespace && value.length > colon + 1)
    return namedNode(namespace + value.slice(colon + 1));
  if (/^(https?:\/\/|urn:)\S+$/.test(value)) return namedNode(value);
  throw new Error(
    `${label} needs a known prefix or an absolute IRI, not "${value}"`,
  );
}

/** ruleIri names the shape compiled from a rule. */
export function ruleIri(name: string): string {
  return "urn:wiki:rule:" + encodeURIComponent(name);
}

/** ruleShapes compiles named rules into a separate SHACL graph for one scope. */
export function ruleShapes(rules: ReadonlyMap<string, Rule>, config: Config) {
  const graph = new RdfGraph();
  for (const [name, rule] of rules) {
    const shape = namedNode(ruleIri(name));
    graph.add(shape, namedNode(RDF_TYPE), sh("PropertyShape"));
    graph.add(
      shape,
      sh("targetClass"),
      term(rule.targetClass, `shapes.${name}.targetClass`, config),
    );
    graph.add(
      shape,
      sh("path"),
      term(rule.path, `shapes.${name}.path`, config),
    );
    graph.add(
      shape,
      sh("severity"),
      sh(rule.severity === "warning" ? "Warning" : "Violation"),
    );
    if (rule.minCount)
      graph.add(
        shape,
        sh("minCount"),
        literal(String(rule.minCount), { datatype: XSD_INTEGER }),
      );
    if (rule.in) {
      let head: ReturnType<typeof namedNode> | ReturnType<typeof blankNode> =
        namedNode(RDF_NIL);
      for (const item of [...rule.in].reverse()) {
        const cell = blankNode();
        graph.add(cell, namedNode(RDF_FIRST), literal(item));
        graph.add(cell, namedNode(RDF_REST), head);
        head = cell;
      }
      graph.add(shape, sh("in"), head);
    }
  }
  return graph;
}

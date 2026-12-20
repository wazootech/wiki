/**
 * convert.ts — graphify graph.json -> Turtle for the #505 trial.
 * Run with: bun convert.ts   (or: deno run --allow-read --allow-write convert.ts)
 * No package dependencies; reads graph.json next to this file.
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

interface Observation {
  confidence: string;
  confidence_score?: number;
  source_file: string;
  source_location?: string;
}
interface Node {
  id: string;
  label: string;
  file_type: string;
  source_file: string;
  source_location?: string;
  community: number;
  norm_label?: string;
  metadata?: { type_path?: string };
  _callable?: boolean;
}
interface Link {
  source: string;
  target: string;
  relation: string;
  confidence: string;
  confidence_score: number;
  source_file: string;
  source_location?: string;
  also_seen?: Observation[];
}
interface Graph {
  directed: boolean;
  multigraph: boolean;
  graph: { graphify_version: string; schema_version?: number };
  nodes: Node[];
  links: Link[];
}

const HERE = dirname(fileURLToPath(import.meta.url));
const NS = "https://wazoo.dev/codegraph/sparql-engine#";
const VOCAB = "https://wazoo.dev/codegraph/sparql-engine/vocab#";
const COMMIT = "e5717460b1319312c14d82a61f8e71a7af7ebbeb";

/** Percent-encode a graphify id for use as a Turtle IRI local name. */
function local(raw: string): string {
  return encodeURIComponent(raw).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** Escape a JS string for a Turtle quoted literal. */
function literal(value: string): string {
  return `"${value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n")
    .replace(/\t/g, "\\t")}"`;
}

const nodeIri = (id: string) => `cgn:n_${local(id)}`;
const edgeIri = (i: number) => `cgn:e_${i}`;
const obsIri = (i: number, k: number) => `cgn:o_${i}_${k}`;

const text = await readFile(join(HERE, "graph.json"), "utf8");
const graph = JSON.parse(text) as Graph;
const lines: string[] = [
  "@prefix cg: <" + VOCAB + "> .",
  "@prefix cgn: <" + NS + "> .",
  "@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .",
  "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .",
  "@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .",
  "",
  "cgn:graph a cg:CodeGraph ;",
  `  cg:graphifyVersion ${literal(graph.graph.graphify_version)} ;`,
  `  cg:sourceCommit ${literal(COMMIT)} ;`,
  '  cg:sourceRepo "wazootech/sparql-engine" ;',
  `  cg:nodeCount ${graph.nodes.length} ;`,
  `  cg:linkCount ${graph.links.length} ;`,
  `  cg:communityCount 132 ;`,
  `  cg:declaredDirected ${graph.directed ? "true" : "false"} ;`,
  '  cg:directionNote "links keep graphify source -> target direction" .',
  "",
];

let quads = 9; // graph metadata statements above
for (const n of graph.nodes) {
  const type = n.file_type.charAt(0).toUpperCase() + n.file_type.slice(1); // Code | Concept
  const s = nodeIri(n.id);
  lines.push(
    `${s} a cg:${type} ;`,
    `  rdfs:label ${literal(n.label)} ;`,
    `  cg:nodeId ${literal(n.id)} ;`,
    `  cg:sourceFile ${literal(n.source_file)} ;`,
    n.source_location === undefined
      ? `  cg:community ${n.community} ;`
      : `  cg:sourceLocation ${literal(n.source_location)} ;\n  cg:community ${n.community} ;`,
    `  cg:callable ${n._callable === true ? "true" : "false"} .`,
    "",
  );
  quads += n.source_location === undefined ? 6 : 7;
}

let observations = 0;
let observationsMissingScore = 0;
let linksMissingLocation = 0;
for (const [i, l] of graph.links.entries()) {
  const s = edgeIri(i);
  const head = [
    `${s} a cg:${l.relation} ;`,
    `  cg:relation ${literal(l.relation)} ;`,
    `  cg:source ${nodeIri(l.source)} ;`,
    `  cg:target ${nodeIri(l.target)} ;`,
    `  cg:confidence ${literal(l.confidence)} ;`,
    `  cg:confidenceScore ${l.confidence_score} ;`,
    `  cg:sourceFile ${literal(l.source_file)} ;`,
  ];
  if (l.source_location === undefined) {
    linksMissingLocation++;
    head.push("  cg:sourceLocationMissing true .");
    quads += 8;
  } else {
    head.push(`  cg:sourceLocation ${literal(l.source_location)} .`);
    quads += 8;
  }
  lines.push(head.join("\n"), "");
  for (const [k, o] of (l.also_seen ?? []).entries()) {
    lines.push(
      `${s} cg:alsoSeen ${obsIri(i, k)} .`,
      `${obsIri(i, k)} a cg:Observation ;`,
      `  cg:confidence ${literal(o.confidence)} ;`,
      o.confidence_score === undefined
        ? "  cg:confidenceScoreMissing true ;"
        : `  cg:confidenceScore ${o.confidence_score} ;`,
      `  cg:sourceFile ${literal(o.source_file)} ;`,
      `  cg:sourceLocation ${literal(o.source_location ?? "")} .`,
      "",
    );
    observations++;
    if (o.confidence_score === undefined) observationsMissingScore++;
    quads += 6;
  }
}

await writeFile(join(HERE, "graph.ttl"), lines.join("\n"), "utf8");
const stats = {
  nodes: graph.nodes.length,
  links: graph.links.length,
  observations,
  observationsMissingScore,
  linksMissingLocation,
  graphMetadataQuads: 9,
  quadsPerNodeWithLocation: 7,
  quadsPerNodeWithoutLocation: 6,
  quadsPerLinkWithLocation: 8,
  quadsPerLinkWithoutLocation: 8,
  quadsPerObservation: 6,
  expectedQuads: quads,
};
await writeFile(
  join(HERE, "conversion-stats.json"),
  JSON.stringify(stats, null, 2) + "\n",
  "utf8",
);
console.log(JSON.stringify(stats));

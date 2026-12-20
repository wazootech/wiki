/**
 * run-queries.ts — load graph.ttl into MemoryStore, run queries.sparql with
 * WazooSparqlEngine, and print/write results.
 * Run: bun run-queries.ts
 *   or: deno run --allow-read --allow-write --config deno.json run-queries.ts
 */
import { MemoryStore, WazooSparqlEngine, parseTurtleQuads } from "../../../../../repos/sparql-engine/src/mod.ts";
import { readFile, writeFile } from "node:fs/promises";

type Row = Record<string, string>;
interface Block { title: string; query: string }

const parseBlocks = (raw: string): Block[] =>
  raw.split(/^# === /m).filter(Boolean).map((block) => {
    const [head, ...rest] = block.split("\n");
    return { title: head.trim().replace(/ ===$/, ""), query: rest.join("\n").trim() };
  });

const table = (rows: Row[], limit: number): string => {
  if (rows.length === 0) return "(no rows)";
  const cols = Object.keys(rows[0]!);
  const cell = (v: string) => v.replace(/\|/g, "\\|").replace(/\n/g, " ");
  const head = `| ${cols.join(" | ")} |`;
  const bar = `| ${cols.map(() => "---").join(" | ")} |`;
  const body = rows.slice(0, limit).map((r) => `| ${cols.map((c) => cell(r[c] ?? "")).join(" | ")} |`);
  return [head, bar, ...body, rows.length > limit ? `| _(${rows.length - limit} more rows)_ |` : ""].join("\n");
};

const ttl = await readFile("graph.ttl", "utf8");
const quads = parseTurtleQuads(ttl);
const store = new MemoryStore(quads);
const engine = new WazooSparqlEngine({ store });
const blocks = parseBlocks(await readFile("queries.sparql", "utf8"));
const output: Array<{ title: string; rows: Row[] }> = [];
const md: string[] = [`# Trial 505 — SPARQL results`, "", `Loaded **${quads.length}** quads into \`MemoryStore\`.`, ""];

for (const block of blocks) {
  const result = await engine.execute({ query: block.query });
  if (result.kind !== "select") throw new Error(`Expected SELECT for ${block.title}, got ${result.kind}`);
  const rows: Row[] = result.data.results.bindings.map((binding) =>
    Object.fromEntries(Object.entries(binding).map(([key, value]) => [key, value.value])),
  );
  output.push({ title: block.title, rows });
  console.log(`${block.title}: ${rows.length} row(s)`);
  console.log(JSON.stringify(rows.slice(0, 3)));
  md.push(`## ${block.title}`, "", `Rows: ${rows.length}`, "", table(rows, 20), "");
}
await writeFile("query-results.json", JSON.stringify({ quadCount: quads.length, queries: output }, null, 2) + "\n");
await writeFile("query-results.md", md.join("\n"));

// Independent cross-check computed from graph.json, without SPARQL.
const g = JSON.parse(await readFile("graph.json", "utf8")) as {
  nodes: Array<{ id: string; label: string; source_file: string }>;
  links: Array<{ source: string; target: string; relation: string; confidence: string }>;
};
const byId = new Map(g.nodes.map((n) => [n.id, n]));
const label = (id: string) => byId.get(id)?.label ?? id;
const memMethodIds = new Set(
  g.nodes.filter((n) => n.source_file === "src/store/memory-store.ts" && n.label.startsWith(".")).map((n) => n.id),
);
const sorted = (xs: string[]) => [...new Set(xs)].sort();
const countBy = (xs: string[]) => Object.fromEntries(sorted(xs).map((k) => [k, xs.filter((x) => x === k).length]));
const communityCounts = countBy(
  g.nodes.filter((n) => n.source_file.startsWith("src/store/")).map((n) => String(n.community)),
);
const checks = {
  nodes: g.nodes.length,
  links: g.links.length,
  q1a: sorted(
    g.links
      .filter((l) => l.relation === "calls" && memMethodIds.has(l.target))
      .map((l) => `${label(l.source)}|${label(l.target)}`),
  ),
  q2: sorted(
    g.links
      .filter((l) => ["imports", "imports_from", "re_exports"].includes(l.relation) && byId.get(l.target)?.source_file === "src/store/memory-store.ts")
      .map((l) => `${l.relation}|${byId.get(l.source)?.source_file}`),
  ),
  q4a: countBy(g.links.filter((l) => l.confidence === "INFERRED").map((l) => l.relation)),
  q5: communityCounts,
};
await writeFile("query-checks.json", JSON.stringify(checks, null, 2) + "\n");
console.log(`quads=${quads.length}; independent checks written to query-checks.json`);

# Trial 505 — graphify as a code-graph generator for Worlds

Short answer: a small Bun/Deno converter turns graphify's `graph.json` into Turtle that `parseTurtleQuads` + `MemoryStore` + `WazooSparqlEngine` load and query, with all edge metadata intact. Full extractions are byte-deterministic; graphify's *incremental* re-extraction is not. Recommend **adopt narrowly**, as a pinned tool with two guardrails, not as a dependency.

## Setup

- Input commit: `e5717460b1319312c14d82a61f8e71a7af7ebbeb` (`docs: use maintained stores as examples (#389)`), the same commit named in the issue.
- Input snapshot: `git -C repos/sparql-engine archive e5717460... -o <tmp>/snapshot.zip`, expanded to a clean temp directory. The workspace checkout was left untouched.
- graphify: pinned `graphifyy==0.9.131`, run via `uvx --from graphifyy==0.9.131 graphify ...`; `graph.graphify_version` in the output confirms `0.9.131`. 31 packages installed by uvx on first use.
- Runtime: Bun 1.4.5 for conversion and queries; Deno also verified (`deno run --allow-read --allow-write --config deno.json run-queries.ts`).
- Engine: `@wazootech/sparql-engine` source at the same commit, imported from `repos/sparql-engine/src/mod.ts` (its `dist/` holds only the compiled CLI binary). No package or dependency changes were made anywhere.

Commands, in order:

```sh
uvx --from graphifyy==0.9.131 graphify --help
# in the clean snapshot:
GRAPHIFY_BACKEND=none uvx --from graphifyy==0.9.131 graphify extract . --code-only
# second run, same directory (incremental):
GRAPHIFY_BACKEND=none uvx --from graphifyy==0.9.131 graphify extract . --code-only
# third run, clean directory:
GRAPHIFY_BACKEND=none uvx --from graphifyy==0.9.131 graphify extract . --code-only --force
bun convert.ts
bun run-queries.ts
```

## 1. Pin and extract

369 code files read; **3,383 nodes, 10,151 links, 132 communities**. `directed: false`, `multigraph: false`, 0 hyperedges, 69 self-loops, and all 10,151 unordered endpoint pairs unique (no collapsed duplicate pairs). Relations: `calls` 2,686, `contains` 2,456, `imports` 2,103, `imports_from` 1,397, `references` 619, `method` 527, `re_exports` 231, `indirect_call` 72, `inherits` 20, `declares` 15, `implements` 9, `cites` 6, `extends` 4, `defines` 3, `dynamic_import` 3. Confidence: **9,896 EXTRACTED** (score 1), **255 INFERRED** (score 0.85, `calls` 183 + `indirect_call` 72), **0 AMBIGUOUS**.

Warnings, verbatim in `extract-run1.log`:

- `--code-only: skipping 30 non-code file(s) (23 docs, 0 papers, 7 images) — no LLM extraction`
- `2503 file(s) not classified (no supported extension or shebang), skipped` and `warning: 2503 of 2902 files seen (86%) have no supported extractor and are missing from this graph entirely.` Most are RDF test fixtures (`.ttl`, `.rq`, `.trig`, `.nq`, `.nt`), as the issue predicted.
- `warning: 1 file(s) had syntax errors and may be partially extracted: src/parser/sparql-context.ts (error region at line 1, 177 symbol(s) extracted)`
- `warning: 44 code file(s) yielded no symbols (0.17 MB)`

No model, API key, or hosted app was used; `GRAPHIFY_BACKEND=none` was set for every run.

## 2. Determinism

| run | mode | `graph.json` SHA-256 | bytes |
| --- | --- | --- | --- |
| 1 | full extraction, fresh dir | `3444B145635AAC1B77E18E00AB851FF1A8F083BC8425EE05DE7E2C52163C2631` | 3,708,873 |
| 2 | second run in same dir (incremental cache) | `24AED89CAFBB13E9A5571B5F4CBF7D16F8D133A3927EF159CDC5921C7D82BC86` | 3,656,694 |
| 3 | fresh dir + `--force` | `3444B145635AAC1B77E18E00AB851FF1A8F083BC8425EE05DE7E2C52163C2631` | 3,708,873 |

Runs 1 and 3 are byte-identical. Run 2 is **not**: node ids are identical, but 398 of 10,151 link contents differ (including `source`, `target`, `relation`, `source_file`, `source_location`) even though counts stay the same. This is graphify's incremental-cache path, not the pinned AST extraction. Determinism therefore holds for full extraction at the pinned version and commit, and requires `--force` or a fresh output directory on every run. `determinism.txt` records the hashes.

## 3. Turtle conversion

`convert.ts` mints `https://wazoo.dev/codegraph/sparql-engine#n_<id>` for nodes, `...#e_<index>` for link statements, and `...#o_<index>_<k>` for `also_seen` observations; ids are percent-encoded. Each node gets `rdf:type` from `file_type` (`cg:Code`/`cg:Concept`), `rdfs:label`, `cg:nodeId`, `cg:sourceFile`, `cg:sourceLocation`, `cg:community`, `cg:callable`. Each link is its own statement with `rdf:type cg:<relation>`, `cg:relation`, `cg:source`, `cg:target` (graphify's source → target direction, ignoring `directed: false`), `cg:confidence`, `cg:confidenceScore`, `cg:sourceFile`, `cg:sourceLocation`. The graph node records `cg:graphifyVersion`, `cg:sourceCommit`, `cg:sourceRepo`, counts, and the declared-directed flag.

Fidelity gaps that were present in the source JSON are preserved rather than invented: 24 nodes and 3 links have no `source_location` (links get `cg:sourceLocationMissing true`); 894 `also_seen` observations are emitted as `cg:Observation` nodes, 243 of which have no score (`cg:confidenceScoreMissing true`).

Quad reconciliation (`conversion-stats.json`): 9 graph + (3,359 × 7 + 24 × 6) nodes + (10,148 × 8 + 3 × 8) links + (894 × 6) observations = **110,238**. `parseTurtleQuads(graph.ttl)` returns exactly 110,238 quads (665 ms). Turtle is 4,046,341 bytes.

## 4–5. Load and query

`run-queries.ts` parses `graph.ttl`, loads it into `MemoryStore`, and runs every block in `queries.sparql` with `WazooSparqlEngine`. Raw results are in `query-results.json` / `query-results.md`; `query-checks.json` recomputes the same answers directly from `graph.json`, and `query-verification.md` compares them.

- Reconciliation: nodes 3,383, statements 10,151, observations 894 — SPARQL and JSON agree.
- **Callers of MemoryStore methods**: 41 direct `caller|method` pairs into methods declared in `src/store/memory-store.ts`; 39 one-hop caller pairs into those callers. Example: `.commit()` calls `.addQuad()` and `.removeQuad()`.
- **Importers of `src/store/memory-store.ts`** across `imports`, `imports_from`, `re_exports`: 140 distinct `(relation, file)` pairs, from `src/mod.ts`, `bench/budget.ts`, `cli/run-cli.ts`, `src/quad-match.ts`, and 136 more.
- **Symbols in `numeric-arithmetic.ts` and what they call**: 25 `(symbol, callee)` rows, e.g. `compareNumericTerms()` → `compareExactDecimals()`, `compareNumericValues()`, `exactDecimalOperand()`.
- **INFERRED edges**: 255 total; grouped 183 `calls` + 72 `indirect_call`, all score 0.85, with source file and line (e.g. `main()` → `.execute()` at `bench/budget.ts:L178`). EXTRACTED edges can be excluded by `cg:confidence`.
- **Communities with `src/store/` symbols**: 12 communities; largest are 52 (24 symbols), 59 (21), 7 (20), 66 (20).

Every SPARQL answer above matched the independent JSON-derived set or count exactly — no missing or extra rows (`query-verification.md`).

## 6. Spot-check

32 stratified edges (27 EXTRACTED, 5 INFERRED) were checked against the source snapshot; full table with verdicts and evidence is in `spot-check.md`.

- EXTRACTED: 23 correct, 0 wrong, 4 unclear. All 4 unclear rows come from the generated minified `playground/app.js`, where a whole program sits on one line. On hand-decidable source edges that is 23/23 = 100%; counting unclear as not correct it is 23/27 = 85.2%.
- INFERRED: 4 correct as inferences (function passed by reference or receiver type inferred), 1 unclear (same minified bundle), 0 wrong. Reported separately as required.

## 7. Optional docs-sync check

Since anchor `9cdacb617f471916642bab3575c58f9fff6dbbf8`, 238 changed `src/**/*.ts` files, all present in the graph. The graph's direct import dependents rank `src/term/mod.ts` (104), `src/parser/rdf-terms.ts` (102), `src/store/memory-store.ts` (71), `src/term/data-factory.ts` (64), `src/wazoo-sparql-engine.ts` (55). The sync procedure maps every `src/**/*.ts` change to `docs/04-source-map.md` plus pages citing the file: 9 of the top 10 hubs are named there; `src/evaluator/join-bindings.ts` (43 dependents) is not. The graph supplies the dependent files readily; deciding which docs page to edit still requires the procedure. Details in `docs-sync-check.md`.

## Success criteria

| Criterion | Verdict | Evidence |
| --- | --- | --- |
| Deterministic for pinned version + commit | **Conditional pass** | Full runs identical (`3444B145…`); incremental rerun differs in 398 links — use `--force`/fresh dir. |
| Every node/link in Turtle; quad count reconcilable | **Pass** | 3,383 node IRIs, 10,151 statement IRIs, 894 observation IRIs; expected = parsed = 110,238. |
| Edge relation, confidence tag, score, source location kept | **Pass (with source gaps preserved)** | All eight edge fields emitted; 3 links without location and 243 observations without score marked explicitly, not fabricated. |
| Parses/loads without errors; each question correct by hand | **Pass** | 110,238 quads parsed in 665 ms; 5 questions ran; independent JSON cross-checks and manual spot-checks agree. |
| ≥90% sampled EXTRACTED edges correct | **Conditional pass** | 23/23 decidable = 100%; 23/27 including minified-bundle unclear = 85.2%. Zero sampled edges judged wrong. |

## Recommendation: adopt narrowly

Adopt the converter as a small, pinned **tool**, not a dependency of any published package, if two guardrails are kept:

1. Always extract with `--force` or into a fresh output directory, and record the version and commit. The incremental cache rewrote 398 links in this trial; anything that consumes `graph.json` must not trust a cached rerun.
2. Exclude generated bundles such as `playground/app.js` (all 4 unclear EXTRACTED rows came from it), and keep INFERRED tagged and filterable.

With those guardrails the graph answers questions grep answers poorly: callers across files, import chains into a module, dependents of a changed source file, and community structure. Metadata survives conversion exactly, and the same RDF loads and queries in the in-memory Worlds engine. Drop would be warranted if the incremental non-determinism or generated-bundle noise could not be contained; here both are avoidable at the extraction boundary.

## Blockers and caveats

- No blockers. All steps completed; nothing was pushed and no other repo was modified.
- `run-queries.ts` imports the engine's TypeScript source; Bun resolves the engine's `@/` alias directly, Deno needs the included `deno.json` import map. Both were verified.
- Accuracy numbers apply to a stratified 32-edge sample, not the whole 10,151-edge graph.
- graphify's warning that 86% of files seen lack an extractor (mostly RDF fixtures) means the graph is a view of code files, not the whole repository.
- Trial scripts live only in `trials/505-graphify/` on branch `trial/505-graphify-codegraph`.

## Artifacts

`graph.json` (3.7 MB), `graph.ttl` (4.0 MB), `convert.ts`, `queries.sparql`, `run-queries.ts`, `deno.json`, `spot-check.md`, `report.md` (this file), plus evidence: `conversion-stats.json`, `query-results.json`, `query-results.md`, `query-checks.json`, `query-verification.md`, `determinism.txt`, `docs-sync-check.md`, `changed-files.txt`, `spot-check-candidates.md`, `extract-run1.log`, `extract-run2.log`, `extract-run3-forced.log`, `run-queries.log`, `deno-run.log`.

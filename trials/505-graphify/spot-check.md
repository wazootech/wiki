# Spot-check of 32 sampled edges

Sample: stratified by relation (8 `calls` EXTRACTED, 3 `calls` INFERRED, 4 `contains`, 4 `imports`, 4 `imports_from`, 3 `re_exports`, 2 `method`, 2 `references`, 2 `indirect_call`), evenly spaced through each relation's edge list in `graph.json`. The source line was read at the edge's recorded `source_location` in the snapshot at `e5717460`, with surrounding source where needed.

| # | idx | relation | confidence | source -> target | edge location | source line | verdict | hand-check note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 156 | calls | EXTRACTED | `innerJoinRef()` (join.test.ts:25) -> `bindingsCompatible()` (join-bindings.ts:49) | join.test.ts:L25 | `if (bindingsCompatible(l, r)) {` | CORRECT | Call site is inside `innerJoinRef` (L18-30); target is the exported function. |
| 2 | 633 | calls | EXTRACTED | `narrowNestedQuad()` (quad-narrow.ts:16) -> `narrowQuadSubject()` (quad-narrow.ts:42) | quad-narrow.ts:L16 | `const subject = narrowQuadSubject(term.subject);` | CORRECT | Direct call to the named function. |
| 3 | 946 | calls | EXTRACTED | `.applyOperation()` -> `.applyLoad()` (playground/app.js:16) | app.js:L16 | minified bundle line | UNCLEAR | Generated minified `playground/app.js`; hand attribution of obfuscated methods is not possible. |
| 4 | 1259 | calls | EXTRACTED | `.statsFor()` -> `.resolve()` (playground/app.js:1) | app.js:L1 | minified bundle line | UNCLEAR | Same generated one-line bundle. |
| 5 | 1571 | calls | EXTRACTED | `.evaluateWithAggregates()` (expression-evaluator.ts:215) -> `.evaluateKept()` (L219) | expression-evaluator.ts:L215 | `return this.evaluateKept(expression, binding, aggregates, context);` | CORRECT | Direct method call on `this`. |
| 6 | 1884 | calls | EXTRACTED | `templateWork()` (update-template.ts:64) -> `templateTriples()` (L18) | update-template.ts:L64 | `work += triplesWork(expandReifiedTriples(templateTriples(pattern)));` | CORRECT | `templateTriples` is called on this line. |
| 7 | 2197 | calls | EXTRACTED | `validateRequest()` (sparql-validate.ts:25) -> `walkPatterns()` (L57) | sparql-validate.ts:L25 | `walkPatterns(operation.where, {` | CORRECT | Direct call. |
| 8 | 2510 | calls | EXTRACTED | `compareResult()` (parity-harness.ts:206) -> `runComunicaConstruct()` (L128) | parity-harness.ts:L206 | `const comunicaQuads = await runComunicaConstruct(` | CORRECT | Direct awaited call. |
| 9 | 9972 | calls | INFERRED | `.evaluateExistsPattern()` -> `.evaluate()` (playground/app.js:1) | app.js:L1 | minified bundle line | UNCLEAR | Minified bundle; INFERRED edges reported separately anyway. |
| 10 | 10033 | calls | INFERRED | `values()` (pattern-compiler.test.ts:27) -> `.execute()` (wazoo-sparql-engine.ts:156) | pattern-compiler.test.ts:L27 | `const response = await engine.execute({ query });` | CORRECT | `engine.execute` resolves to method at L156; only the receiver type is inferred. |
| 11 | 10094 | calls | INFERRED | `pathBindings()` (test-helpers.ts:69) -> `.execute()` (wazoo-sparql-engine.ts:156) | test-helpers.ts:L69 | `const result = await engine.execute({ query });` | CORRECT | Same inferred receiver resolution. |
| 12 | 7206 | contains | EXTRACTED | `engine_bench.ts` -> `LARGE_JOIN_BENCH_OPTIONS` (bench/engine_bench.ts:1492) | engine_bench.ts:L1492 | `const LARGE_JOIN_BENCH_OPTIONS = { warmup: 2_000, iterations: 30 };` | CORRECT | File contains the constant declaration. |
| 13 | 7820 | contains | EXTRACTED | `app.js` -> `or()` (playground/app.js:1) | app.js:L1 | minified bundle line | UNCLEAR | Minified bundle. |
| 14 | 8434 | contains | EXTRACTED | `sparql-context.ts` -> `alternativePath()` (L1115) | sparql-context.ts:L1115 | `export function alternativePath(` | CORRECT | Function declared at that line (one of 177 symbols in this file; graphify warned of a syntax error in this file too). |
| 15 | 9048 | contains | EXTRACTED | `expression-oracle.ts` -> `SparqlJsonTerm` (L21) | expression-oracle.ts:L21 | `interface SparqlJsonTerm {` | CORRECT | Interface declared at that line. |
| 16 | 3301 | imports | EXTRACTED | `casts.ts` (casts.ts:22) -> `booleanOperand()` (cast-operand.ts:10) | casts.ts:L22 | `import { booleanOperand, stringOperand } from "@/evaluator/cast-operand.ts";` | CORRECT | Imported symbol resolved to its definition. |
| 17 | 3827 | imports | EXTRACTED | `select-order.ts` (L2) -> `SelectQuery` (ast.ts:235) | select-order.ts:L2 | `import type { Expression, SelectQuery } from "@/parser/sparql-parser.ts";` | CORRECT | Import is from sparql-parser.ts, which re-exports the type defined in ast.ts:235; graphify resolved to the definition. |
| 18 | 4353 | imports | EXTRACTED | `turtle-generated.ts` (L5) -> `prefixedName()` (turtle-context.ts:465) | turtle-generated.ts:L5 | `import {` (multi-line) | CORRECT | `prefixedName` is in the import list at L27; target is its definition. |
| 19 | 4879 | imports | EXTRACTED | update-limits.test.ts (L7) -> `WazooSparqlEngineOptions` (wazoo-sparql-engine.ts:48) | L7 | `import type { WazooSparqlEngineOptions } from "@/wazoo-sparql-engine.ts";` | CORRECT | Direct type import. |
| 20 | 5253 | imports_from | EXTRACTED | `main.ts` (cli/main.ts:5) -> `ref_node_fs` (external, no file) | cli/main.ts:L5 | `import { readFile } from "node:fs/promises";` | CORRECT | External module reference; graphify records `ref_node_fs` with no source file. |
| 21 | 5602 | imports_from | EXTRACTED | pattern-work.test.ts (L6) -> `join-bindings.ts` (L1) | L6 | `import { sharedVars } from "@/evaluator/join-bindings.ts";` | CORRECT | Import from that file. |
| 22 | 5952 | imports_from | EXTRACTED | turtle-writer.ts (L2) -> `blank-node-labels.ts` (L1) | L2 | `import { blankNodeLabels } from "@/serialize/blank-node-labels.ts";` | CORRECT | Import from that file. |
| 23 | 6301 | imports_from | EXTRACTED | canonical-store.test.ts (L5) -> `parity-harness.ts` (L1) | L5 | `import { canonicalStoreQuads } from "./parity-harness.ts";` | CORRECT | Import from that file. |
| 24 | 2843 | re_exports | EXTRACTED | sparql-parser.ts (L3) -> `parser/mod.ts` (L1) | L3 | `export type * from "./mod.ts";` | CORRECT | Re-export of that module. |
| 25 | 6892 | re_exports | EXTRACTED | `src/mod.ts` (L16) -> `WazooSparqlTransaction` (wazoo-sparql-engine.ts:28) | src/mod.ts:L16 | `export type {` | CORRECT | L16-19 re-export `WazooSparqlTransaction` from that file. |
| 26 | 6969 | re_exports | EXTRACTED | term/mod.ts (L13) -> `XSD` (numeric.ts:7) | L13 | `export {` | CORRECT | L13-28 exports `XSD` from `term/numeric.ts`. |
| 27 | 9504 | method | EXTRACTED | `us` -> `.constructor()` (playground/app.js:1) | app.js:L1 | minified bundle line | UNCLEAR | Minified bundle; class/method names not hand-verifiable. |
| 28 | 9768 | method | EXTRACTED | `MiniEventEmitter` -> `.listenerCount()` (event-emitter-base.ts:103) | L103 | `public listenerCount(eventName: string \| symbol): number {` | CORRECT | Method defined on that class at that line. |
| 29 | 3026 | references | EXTRACTED | `.execute()` (wazoo-sparql-engine.ts:156) -> `SparqlResponse` (interface.ts:63) | L156 | `public async execute(request: SparqlRequest): Promise<SparqlResponse> {` | CORRECT | Return-type reference to that interface. |
| 30 | 6781 | references | EXTRACTED | `.match()` (graph-scoped-store.ts:74) -> `RdfTerm` (rdf-terms.ts:72) | L74 | `public match(` | CORRECT | L75-78 use `RdfTerm` in the signature. |
| 31 | 9914 | indirect_call | INFERRED | link-check.ts (L96) -> `worker()` (L89) | L96 | `Array.from({ length: Math.min(CONCURRENCY, pool.length) }, worker),` | CORRECT (as inference) | Function is passed as a callback, so an indirect call is plausible; not a direct call site. |
| 32 | 10133 | indirect_call | INFERRED | heldout-fuzz.ts (L751) -> `generateAggregate()` (L596) | L751 | `generateAggregate,` | CORRECT (as inference) | Function passed by reference; plausible indirect call, unverified at runtime. |

## Tally

- `EXTRACTED`: 27 sampled — 23 correct, 0 wrong, 4 unclear. All 4 unclear rows are from the generated minified `playground/app.js` bundle, where a single line holds the whole program.
- Correct among hand-decidable `EXTRACTED`: 23/23 = 100%.
- Correct among all sampled `EXTRACTED`, counting unclear as not correct: 23/27 = 85.2%.
- `INFERRED`: 5 sampled — 4 correct as inferences, 0 wrong, 1 unclear (same minified bundle); reported separately as required.
- No sampled edge was judged wrong. The minified bundle is the only source of uncertainty, and it is a generated file rather than hand-written TypeScript.

`spot-check-candidates.md` is the raw generated sample with source lines; this file is the reviewed verdicts.

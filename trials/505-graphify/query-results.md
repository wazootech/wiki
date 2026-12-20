# Trial 505 — SPARQL results

Loaded **110238** quads into `MemoryStore`.

## Q0a: Reconcile node count

Rows: 1

| nodes |
| --- |
| 3383 |


## Q0b: Reconcile link/statement count

Rows: 1

| edges |
| --- |
| 10151 |


## Q0c: Reconcile also_seen observation count

Rows: 1

| observations |
| --- |
| 894 |


## Q1a: Functions that call MemoryStore methods directly

Rows: 41

| caller | method |
| --- | --- |
| .add() | .addQuad() |
| .commit() | .addQuad() |
| .commit() | .removeQuad() |
| .constructor() | .addQuad() |
| .countQuads() | .getQuads() |
| .currentQuads() | .getQuads() |
| .delete() | .removeQuad() |
| .deleteGraph() | .removeMatches() |
| .getQuads() | .smallestBucket() |
| .import() | .addQuad() |
| .match() | .getQuads() |
| .match() | .match() |
| .parseResultSetTtl() | .addQuad() |
| .parseResultSetTtl() | .getQuads() |
| .remove() | .removeQuad() |
| .removeMatches() | .getQuads() |
| .removeMatches() | .removeQuad() |
| .scanSize() | .smallestBucket() |
| .storeQuadRecords() | .getQuads() |
| .storeQuadStrings() | .getQuads() |
| _(21 more rows)_ |

## Q1b: One-hop callers of those callers

Rows: 39

| outer | directCaller |
| --- | --- |
| .applyDeleteInsert() | buildDatasetStore() |
| .compareQueryReference() | .parseResultSetTtl() |
| .compareUpdate() | .storeQuadRecords() |
| .compareUpdate() | .storeQuadStrings() |
| .countQuads() | .getQuads() |
| .currentQuads() | .getQuads() |
| .datasetFor() | buildDatasetStore() |
| .deleteGraph() | .removeMatches() |
| .executeUpdate() | .commit() |
| .match() | .currentQuads() |
| .match() | .getQuads() |
| .match() | .match() |
| .parseResultSetTtl() | .getQuads() |
| .removeMatches() | .getQuads() |
| .storeQuadRecords() | .getQuads() |
| .storeQuadStrings() | .getQuads() |
| assertSame() | .getQuads() |
| classifyEntry() | .getQuads() |
| collectGraphData() | .getQuads() |
| collectValues() | .getQuads() |
| _(19 more rows)_ |

## Q2: Files importing src/store/memory-store.ts (imports, imports_from, re_exports)

Rows: 140

| rel | file |
| --- | --- |
| imports | bench/budget.ts |
| imports | bench/engine_bench.ts |
| imports | bench/heldout-fuzz.ts |
| imports | bench/memory-probe.ts |
| imports | bench/parse-profile.ts |
| imports | cli/run-cli.ts |
| imports | playground/datasets/verify.ts |
| imports | src/evaluator/execution-limits.test.ts |
| imports | src/evaluator/fresh-blank-nodes.test.ts |
| imports | src/evaluator/load-policy.test.ts |
| imports | src/evaluator/path-scan.test.ts |
| imports | src/evaluator/pattern-compiler.test.ts |
| imports | src/evaluator/pattern-work.test.ts |
| imports | src/evaluator/update-evaluator-load.test.ts |
| imports | src/evaluator/update-evaluator-pending.test.ts |
| imports | src/evaluator/update-evaluator-test-helpers.ts |
| imports | src/evaluator/update-evaluator.test.ts |
| imports | src/graph-scoped-store.ts |
| imports | src/planner/join-cost-estimator.test.ts |
| imports | src/planner/join-order-search.test.ts |
| _(120 more rows)_ |

## Q3: Symbols contained in numeric-arithmetic.ts and what they call

Rows: 25

| symbol | callee |
| --- | --- |
| compareNumericTerms() | compareExactDecimals() |
| compareNumericTerms() | compareNumericValues() |
| compareNumericTerms() | exactDecimalOperand() |
| compareNumericTerms() | numericValue() |
| compareNumericTerms() | promotedNumber() |
| compareNumericTerms() | promotedType() |
| floatingArithmetic() |  |
| negateNumeric() | exactDecimalOperand() |
| negateNumeric() | formatExactDecimal() |
| negateNumeric() | formatNumber() |
| negateNumeric() | numericValue() |
| numericArithmetic() | decimalArithmetic() |
| numericArithmetic() | exactDecimalOperand() |
| numericArithmetic() | floatingArithmetic() |
| numericArithmetic() | formatExactDecimal() |
| numericArithmetic() | formatNumber() |
| numericArithmetic() | numericValue() |
| numericArithmetic() | promotedNumber() |
| numericArithmetic() | promotedType() |
| promotedNumber() | floatFromText() |
| _(5 more rows)_ |

## Q4a: INFERRED edges by relation and count

Rows: 2

| rel | n |
| --- | --- |
| calls | 183 |
| indirect_call | 72 |


## Q4b: INFERRED edges with score and source location

Rows: 255

| rel | score | file | loc | sourceLabel | targetLabel |
| --- | --- | --- | --- | --- | --- |
| calls | 0.85 | bench/budget.ts | L178 | main() | .execute() |
| calls | 0.85 | bench/engine_bench.ts | L1349 | benchConstructTrio() | .execute() |
| calls | 0.85 | bench/engine_bench.ts | L1312 | benchSelectTrio() | .execute() |
| calls | 0.85 | bench/engine_bench.ts | L1391 | benchUpdateTrio() | .execute() |
| calls | 0.85 | bench/engine_bench.ts | L672 | oxigraphBindingRecord() | .keys() |
| calls | 0.85 | bench/engine_bench.ts | L675 | oxigraphBindingRecord() | .get() |
| calls | 0.85 | bench/engine_bench.ts | L764 | verifyAskEquality() | .execute() |
| calls | 0.85 | bench/engine_bench.ts | L793 | verifyConstructEquality() | .execute() |
| calls | 0.85 | bench/engine_bench.ts | L837 | verifyConstructIsoEquality() | .execute() |
| calls | 0.85 | bench/engine_bench.ts | L714 | verifySelectEquality() | .execute() |
| calls | 0.85 | bench/engine_bench.ts | L894 | verifyUpdateEquality() | .execute() |
| calls | 0.85 | bench/heldout-fuzz.ts | L285 | oxigraphBindingRecord() | .keys() |
| calls | 0.85 | bench/heldout-fuzz.ts | L288 | oxigraphBindingRecord() | .get() |
| calls | 0.85 | bench/heldout-fuzz.ts | L800 | runWazoo() | .execute() |
| calls | 0.85 | cli/run-cli.ts | L82 | runCli() | .readTextFile() |
| calls | 0.85 | cli/run-cli.ts | L84 | runCli() | .addQuad() |
| calls | 0.85 | cli/run-cli.ts | L91 | runCli() | .execute() |
| calls | 0.85 | playground/app.js | L16 | .execute() | .parse() |
| calls | 0.85 | playground/app.js | L16 | .execute() | .executeUpdate() |
| calls | 0.85 | playground/app.js | L16 | .execute() | .evaluateQuery() |
| _(235 more rows)_ |

## Q5: Communities containing symbols from src/store/

Rows: 12

| community | symbols |
| --- | --- |
| 52 | 24 |
| 59 | 21 |
| 7 | 20 |
| 66 | 20 |
| 23 | 14 |
| 91 | 13 |
| 2 | 12 |
| 31 | 6 |
| 26 | 3 |
| 128 | 3 |
| 8 | 2 |
| 28 | 1 |


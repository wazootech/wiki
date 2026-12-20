# Optional docs-sync cross-check (trial 505)

- Anchor: `9cdacb617f471916642bab3575c58f9fff6dbbf8`; head: `e5717460b1319312c14d82a61f8e71a7af7ebbeb`.
- Changed `src/**/*.ts` files: 238; of those present in the graph: 238.
- Sync procedure maps every `src/**/*.ts` change to `04-source-map.md` plus any page citing the file.

| changed source file | in graph | graph dependents (import/imports_from/re_exports, direct) | cited in 04-source-map.md |
| --- | --- | --- | --- |
| `src/term/mod.ts` | yes | 104: `bench/engine_bench.ts`, `bench/heldout-fuzz.ts`, `src/evaluator/expression-evaluator.ts`, `test/parity/parity-canonical.ts`, `test/parity/parity-harness.ts`, `test/w3c/runner.ts`, … | yes |
| `src/parser/rdf-terms.ts` | yes | 102: `bench/parse-profile.ts`, `src/evaluator/aggregate.ts`, `src/evaluator/aggregate-helpers.ts`, `src/evaluator/aggregate-numeric.ts`, `src/evaluator/bgp-evaluator.ts`, `src/evaluator/cast-boolean.ts`, … | yes |
| `src/store/memory-store.ts` | yes | 71: `src/mod.ts`, `bench/budget.ts`, `bench/engine_bench.ts`, `bench/heldout-fuzz.ts`, `bench/memory-probe.ts`, `bench/parse-profile.ts`, … | yes |
| `src/term/data-factory.ts` | yes | 64: `src/term/mod.ts`, `bench/heldout-fuzz.ts`, `src/evaluator/aggregate-helpers.ts`, `src/evaluator/aggregate-numeric.ts`, `src/evaluator/bgp-evaluator.ts`, `src/evaluator/cast-boolean.ts`, … | yes |
| `src/wazoo-sparql-engine.ts` | yes | 55: `src/wazoo-sparql-engine-limits.test.ts`, `src/wazoo-sparql-engine-test-helpers.ts`, `src/wazoo-sparql-engine-update-commit.test.ts`, `src/wazoo-sparql-engine-update-limits.test.ts`, `src/mod.ts`, `bench/memory-probe.ts`, … | yes |
| `src/parser/ast.ts` | yes | 52: `src/parser/mod.ts`, `src/evaluator/aggregate.ts`, `src/evaluator/aggregate-helpers.ts`, `src/evaluator/bgp-evaluator.ts`, `src/evaluator/counted-result.ts`, `src/evaluator/counted-result.test.ts`, … | yes |
| `src/evaluator/execution-limits.ts` | yes | 48: `src/evaluator/aggregate.ts`, `src/evaluator/aggregate-helpers.ts`, `src/evaluator/bgp-evaluator.ts`, `src/evaluator/binding-arrays.ts`, `src/evaluator/counted-keys.ts`, `src/evaluator/counted-result.ts`, … | yes |
| `src/parser/sparql-parser.ts` | yes | 45: `src/evaluator/counted-result.test.ts`, `src/quad-match.ts`, `src/evaluator/bgp-evaluator.ts`, `src/evaluator/update-evaluator.test.ts`, `src/wazoo-sparql-engine-update-data.test.ts`, `src/evaluator/execution-limits.test.ts`, … | yes |
| `src/evaluator/join-bindings.ts` | yes | 43: `src/evaluator/hash-index.ts`, `src/evaluator/inner-join.ts`, `src/evaluator/join-hash-index.ts`, `src/evaluator/join-triple-pattern-lazy.ts`, `src/evaluator/join-values.ts`, `src/evaluator/left-join.ts`, … | no |
| `src/term/identity.ts` | yes | 41: `src/term/mod.ts`, `bench/parse-profile.ts`, `src/evaluator/aggregate.ts`, `src/evaluator/aggregate-helpers.ts`, `src/evaluator/bgp-evaluator.ts`, `src/evaluator/counted-keys.ts`, … | yes |

Only 9/10 of the highest-dependent changed files are named in `04-source-map.md`; the graph can list their dependents directly, but it does not decide which docs page the sync procedure requires.

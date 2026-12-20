# Trial report: open-ontologies as offline SHACL and vocabulary checker (issue #506)

## Tool and route

- **Version:** open-ontologies v2.1.0 (release 2026-10-23).
- **Route:** native Windows x86_64 binary `open-ontologies-x86_64-pc-windows-msvc.exe`, SHA256 verified against the release `SHASUMS.txt`. Binary kept outside the repo at `<local temp dir>\open-ontologies-v2.1.0.exe`.
- **Mode:** `OPEN_ONTOLOGIES_STORAGE_MODE=persistent` with a dedicated `--data-dir` per run outside the repo. The default in-memory store does not carry `load` between commands.
- `shacl` exit 2 (`conforms:null`) was treated as not checked, never a pass. `vocab-check` exit 0 with `conforms:false` was also treated as a failure by reading the JSON.

## What was done

1. Grounded the ontology in `repos/wazoo-twins/src/world/schema.ts` (`Classes`, `Props`, `RequiredProps`) and wrote `ontology.ttl` as an OWL Turtle draft declaring all 14 classes and all properties the data uses, including labels, provenance (`source`, `retrievedAt`, `blame`), and supersession (`supersededBy`, `supersedesStatement`). Nothing was changed in `wazoo-twins`.
2. Wrote `shapes.ttl` restating every `RequiredProps` rule as `sh:minCount 1`, requiring `rdfs:label`, requiring provenance on every fact, and adding datatype checks marked PROPOSED where the ontology gives a clear range. Every class is targeted with `sh:targetClass`.
3. Wrote `export.ts` and a synthetic `fixture.ttl` (14 fictional facts: one per class, no personal data). `bun run export.ts` reproduces the fixture content. No stored graph was touched.
4. Ran offline checks: `validate` on the fixture; `load` + `shacl` with the shapes; `load` ontology + `vocab-check` on the fixture; `lint` on the ontology. Raw JSON/text outputs and exit codes are in `reports/`.
5. Seeded five defects in `fixtures/defective.ttl` (missing required property, misspelled class, undeclared predicate, missing provenance, malformed date) plus an extra missing-label case, then reran checks.
6. Compared with `validateFact` and the wiki toolchain's `wiki check` / SHACL path; see `comparison.md` and `seeded-defects.md`.
7. Reviewed an ontology change: added `twin:Alert` + `twin:severity`, removed `twin:contact` in `fixtures/ontology-proposed.ttl`. Ran `diff` and `plan` (`load` current ontology first). Results in `reports/diff-ontology.json` and `reports/plan-ontology.json`.

## Results

| Check | Result |
| --- | --- |
| `validate fixture.ttl` | **Pass** â€” exit 0, valid Turtle, 120 triples (= 14 facts declared in the export; counts match the fixture). |
| `shacl fixture.ttl` | **Pass** â€” exit 0, `conforms:true`, 14 focus nodes, 0 violations. |
| `vocab-check fixture.ttl` | **Pass** â€” `conforms:true`, 43 predicates / 14 types checked, 0 hallucinated terms. |
| `lint ontology.ttl` | **Pass with findings** â€” exit 0, 46 `missing_domain` info issues; triaged as modeling choice, not defects. |
| Seeded defects | **Pass** â€” SHACL caught missing required property, missing provenance, malformed date, and missing label; vocab-check caught misspelled class and undeclared predicate. No seeded defect missed by both. |
| Comparison | **Pass** â€” SHACL + vocab-check reproduce every `validateFact` rejection tested, with no false pass on the clean fixture. |
| `diff` | **Pass** â€” 7 added triples, 4 removed triples; added `Alert` class and `severity` property; removed `contact`. |
| `plan` | **Partial** â€” added/removed terms, blast radius 4 triples, and `risk_score:high` reported; conservativity verdict `undecided_not_an_extension` because `oo-cert` is not installed locally. Treated as a finding, not a clean conservativity result. |

## Success criteria

- Valid Turtle and matching triple count: **pass** (120 triples, 14 facts).
- SHACL + vocab-check reproduce existing rejections with no false passes: **pass** for the tested cases.
- Every seeded defect caught by SHACL or vocab-check: **pass**.
- Every extra finding triaged: **pass** (46 lint `missing_domain` findings = modeling choice).
- No secrets, no personal data, nothing written to a stored graph: **pass** (fixture is synthetic; exports/reports use `example.invalid`, `fixture:synthetic`, and generic role names; only temp data dirs outside the repo were used).
- Note: an exact triple-count comparison against a *real* stored graph was not possible because this trial deliberately used a fixture; the export script's fact count matches the fixture rather than live Twins memory.

## Recommendation: **Adopt as an offline pre-merge/pre-write checker, narrowly**

Use `validate` + `shacl` + `vocab-check` as an offline gate on Turtle exported from the Wiki API / Twins memory before a write or PR is accepted. Do **not** use the open-ontologies store in place of Worlds, do not run it as a service in the write path, do not write back to the stored graph, and do not let it gate on `plan` conservativity until `oo-cert` is available in CI. Keep `wiki check` as the authoritative checker for wiki-specific integrity; open-ontologies adds an independent closed-world vocabulary check that wiki SHACL alone does not provide.

Practical guardrails for adoption:

- Read JSON `conforms`/`hallucinated_terms`, not exit codes alone (`vocab-check` exited 0 while non-conforming).
- Treat `shacl` exit 2 as â€œnot checkedâ€; also inspect `unmatched_shapes` so a misspelled class cannot look like a pass.
- Keep ontology, shapes, and export under version control; require a fixture so no personal data is exported from real memory in CI.

## Fit alongside Wiki API for Twins memory management

Twins is expected to manage memory through the Wiki API. A practical flow is: Wiki API remains the only writer of memory; an export step produces Turtle from the current facts; the offline checker runs `validate`, `shacl`, and `vocab-check` against the draft ontology and shapes; findings are attached to the change before it is accepted. This keeps the write path authoritative and auditable while adding a deterministic second opinion. Supersession/provenance predicates are declared in the ontology and required by the shapes, so a correction that drops provenance or invents a predicate is caught before it lands.

## Blockers / limitations

- `oo-cert` is not installed, so `plan`'s conservativity check is an engine opinion (`undecided_not_an_extension`) rather than a machine-checked theorem. The plan output is still useful for term delta, blast radius, and risk score.
- Windows release exists, so no Docker/WSL workaround was needed; however, daemon-backed MCP/service mode was explicitly out of scope.
- The ontology is a draft derived from `schema.ts`, not the person-owned `docs/ontology.md`; no ontology owned by a person was changed.

# Seeded defect detection (issue #506 trial)

Seeded into `fixtures/defective.ttl`, a synthetic copy of the fixture graph. No personal data.

Each run used `OPEN_ONTOLOGIES_STORAGE_MODE=persistent` with a dedicated `--data-dir` outside the repo. For SHACL, the defective graph was loaded first; for vocab-check, the draft ontology was loaded first. Raw results are in `reports/`.

| # | Seeded defect | Detected by | Evidence | Not detected by | Correctly caught? |
| --- | --- | --- | --- | --- | --- |
| 1 | Missing required property: `ex:task-missing-status` is a `twin:Task` without `twin:status` | **SHACL** | `shacl-defective.json`: `violation_count:6`, violation with `constraint:minCount`, `focus_node ...task-missing-status`, `path .../status`, message `Task requires twin:status.` | `vocab-check` (predicate is declared); `validate` (syntax still valid) | Yes |
| 2 | Misspelled class: `ex:person-typo a twin:Persn` | **vocab-check** | `vocab-check-defective.json`: `hallucinated_terms` includes `https://wazoo.dev/twins#Persn` | `shacl` (no `sh:targetClass` matches `twin:Persn`, so no focus node); `validate` | Yes |
| 3 | Undeclared predicate: `twin:favoriteColor` on `ex:person-undeclared-pred` | **vocab-check** | `vocab-check-defective.json`: `hallucinated_terms` includes `https://wazoo.dev/twins#favoriteColor` | `shacl` (no constraint on unknown predicates); `validate` | Yes |
| 4 | Missing provenance: `ex:event-missing-provenance` has no `source`, `retrievedAt`, or `blame` | **SHACL** | `shacl-defective.json`: three `minCount` violations on that focus node for `twin:blame`, `twin:retrievedAt`, `twin:source` | `vocab-check` (all three predicates are declared; absence is not checked); `validate` | Yes |
| 5 | Malformed date: `ex:deadline-bad-date` has `twin:due "next Tuesday"^^xsd:dateTime` and `twin:retrievedAt "yesterday"^^xsd:dateTime` | **SHACL** (PROPOSED datatype checks) | `shacl-defective.json`: two `DatatypeConstraintComponent` violations on that focus node | `validate` (exit 0; lexical Turtle is valid); `vocab-check` | Yes |

Extra case (not one of the five required seeds): `fixtures/missing-label.ttl`, a Task with no `rdfs:label`. `shacl-missing-label.json` shows exit 1 and one `minCount` violation on `rdfs:label` via `LabelShape`, confirming SHACL covers the existing `validateFact` label rejection.

## Notes

- `vocab-check-defective.json` has `conforms:false` but exit code 0. Automation must not treat exit 0 as a pass for this command.
- SHACL reported `unmatched_shapes` for classes with no instances in the defective fixture. Those are “not checked” for that run, not passes; this is why the clean fixture and defective fixture both keep at least one node per declared class.
- The full five-case check combined: SHACL caught 1, 4, 5 (+ label extra); vocab-check caught 2 and 3. No seeded defect was missed by both.

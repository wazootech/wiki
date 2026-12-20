# Comparison against existing checks (issue #506 trial)

## Existing checks compared

- **Twins `validateFact`** in `repos/wazoo-twins/src/world/schema.ts`: rejects unknown class, empty/missing label, and missing/empty required property from `RequiredProps`. It does **not** reject unknown predicates, malformed datatypes, missing provenance, or invalid RDF syntax.
- **Wiki toolchain `wiki check`** (this repo, `src/wiki/shacl.ts`): SHACL validation over a wiki-derived RDF graph plus frontmatter/JSON-schema/route checks. Its SHACL engine is `rdf-validate-shacl`; shapes are discovered from the data graph with `loadShapes`. It is the natural comparison for a wiki vault exported as Turtle.
- **`open-ontologies`** here: `validate` (RDF/OWL syntax), `shacl` (our restated shapes), `vocab-check` (closed-world vocabulary), `lint` (ontology hygiene).

## Findings

One row per finding. “Existing” is the check that already rejects/reports the issue today. “Correct?” is a human judgement on the reported finding.

| Finding (case) | Existing check result | open-ontologies result | Correct? | Did other tool(s) miss it? |
| --- | --- | --- | --- | --- |
| Clean fixture: 14 Twins-shaped facts, every class required property present, label + provenance present | `validateFact`: no rejection; `wiki check`: no SHACL violation (equivalent clean graph) | `validate` exit 0 (120 triples); `shacl` exit 0 `conforms:true` (14 focus nodes, 0 violations); `vocab-check` `conforms:true` (43 predicates, 14 types, 0 hallucinated) | Yes | No false passes observed on the clean fixture. |
| Missing required property: `Task` without `twin:status` | `validateFact` rejects (`missing required property "status"`) | `shacl` exit 1, `constraint:minCount`, path `twin:status` on `ex:task-missing-status` | Yes | `vocab-check` missed it (it checks term declarations, not per-class required properties). `validate` does not check this (syntax only). |
| Misspelled class: `twin:Persn` | `validateFact` rejects (`unknown class`) | `vocab-check` flagged `https://wazoo.dev/twins#Persn`; `shacl` did **not** flag it because no shape targets `twin:Persn` | Yes | `shacl` missed it -- expected limitation of `sh:targetClass` and the reason `vocab-check` is required. `validate` does not check this. |
| Undeclared predicate: `twin:favoriteColor` | `validateFact` does **not** reject it (only required-property presence is checked) | `vocab-check` flagged `https://wazoo.dev/twins#favoriteColor`; `shacl` did not flag it | Yes, genuine gap | Existing check missed it. This is a real improvement from closed-world vocab checking. |
| Missing provenance (Event without source/retrievedAt/blame) | `validateFact` does **not** reject it; Twin guardrails require provenance but the validator omits it | `shacl` exit 1, three `minCount` violations (source, retrievedAt, blame) on `ex:event-missing-provenance` | Yes, matches the stated Twin guardrail | Existing check missed it. `vocab-check` also missed it (all three predicates are declared; absent predicates are not an error there). |
| Malformed date (`due`/`retrievedAt` typed `xsd:dateTime` with lexical `next Tuesday` / `yesterday`) | `validateFact` does **not** check datatypes; `wiki check` would only catch this if a shape declares the datatype | `shacl` exit 1, two `DatatypeConstraintComponent` violations on `ex:deadline-bad-date` | Yes, under the PROPOSED datatype checks in `shapes.ttl` | Existing check missed it; `validate` exit 0 (Turtle syntax is valid), `vocab-check` missed it. |
| Missing label (extra case, Task without `rdfs:label`) | `validateFact` rejects (`missing label for Task`) | `shacl` exit 1, `minCount` on `rdfs:label` via `LabelShape` | Yes | `vocab-check` missed it; `validate` does not check it. |
| Draft ontology lint: 46 `missing_domain` info findings | No equivalent in `validateFact` or `wiki check` | `lint` exit 0, `issue_count:46`, all `severity:info` | Modeling choice, not a defect | These are reported by `lint` only. The draft intentionally omits `rdfs:domain` because several properties are shared across classes and the Twins ontology source (`schema.ts`) groups properties by class rather than declaring formal domains. Triage: **modeling choice**, not a bug. |

## Verdict on comparison

- `shacl` reproduces every rejection `validateFact` makes for required properties and labels, and adds provenance + proposed datatype checks.
- `vocab-check` covers the class-name case that `shacl` cannot see (`sh:targetClass` silently has no focus node). Together there is no false pass among the seeded cases.
- `vocab-check`'s non-conforming result returned exit 0: automation must read the JSON `conforms` / `hallucinated_terms`, not the exit code alone.
- `validate` is syntax-only and does not replace semantic checks.

## Wiki vaults exported as Turtle

The same pairing applies to wiki vaults: a wiki-derived Turtle export can be checked for syntax (`validate`), SHACL constraint conformance (`shacl`) using shapes already discoverable via `loadShapes`, and undeclared schema/predicate terms (`vocab-check`) using an OWL vocabulary drafted from the vault's JSON-Schema/frontmatter vocabulary. `wiki check` remains the richer source of truth for wiki-specific integrity (routes, frontmatter schema, layouts, broken links); open-ontologies is an offline second opinion, not a replacement.

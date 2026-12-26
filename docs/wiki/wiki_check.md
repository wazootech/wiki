---
type: TechArticle
description: Integrity checks — SHACL validation, JSON Schema frontmatter, route safety, and layout frontmatter.
---

# `wiki check`

Run **integrity** checks on the wiki: strict **SHACL** validation, **JSON Schema** frontmatter validation, route safety, output collisions, and layout frontmatter contracts.

Exits **0 silently** on success unless `-v` is set. See [Design Philosophies](Design_Philosophies.md).

## Usage

```bash
wiki check
wiki check wiki/Some_Page.md
wiki check wiki/A.md wiki/B.md
wiki check -v
wiki check --strict
wiki check -f json wiki/Some_Page.md
```

## Options

| Flag              | Description                                                                           |
| ----------------- | ------------------------------------------------------------------------------------- |
| `FILE...`         | Optional documents; otherwise entire wiki (scoped mode: SHACL + JSON Schema per file) |
| `-v`, `--verbose` | Print warnings                                                                        |
| `--strict`        | Treat warnings as errors (exit 1)                                                     |
| `-f`, `--format`  | `text` (default) or `json`; see [JSON output](#json-output)                           |
| `--json`          | Shorthand for `--format json`                                                         |

## What is checked

### Full wiki (default)

`wiki check` with no `FILE` argument runs every check below.

### Always errors (not configurable)

- **SHACL** — shapes from wiki frontmatter (`sh:NodeShape`, etc.) on the full RDF graph
- **Route safety** — unsafe path segments (spaces, reserved characters, and similar)
- **Output collisions** — two wiki sources mapping to the same built URL (against default `_site` layout)

### Configurable (`check.*` in `wiki.yaml`)

| Rule key              | What it audits                                                      |
| --------------------- | ------------------------------------------------------------------- |
| `missing_layout_file` | `wazoo:layout` paths that do not resolve to a readable `.html` file |
| `frontmatter_schema`  | Frontmatter that fails JSON Schema validation                       |
| `missing_schema_ref`  | `wazoo:jsonSchema` paths or URLs that cannot be loaded              |
| `shape_definition`    | Ill-formed SHACL shape pages (see [below](#shape-definitions))      |
| `shape_unused`        | Node shape pages that validate nothing                              |
| `remote_schema_refs`  | Policy for remote schema URLs: `allow`, `deny`, or `allowlist`      |
| `remote_schema_hosts` | Hostnames allowed when `remote_schema_refs` is `allowlist`          |

Default: `missing_layout_file`, `frontmatter_schema`, `missing_schema_ref`, and `shape_definition` are `error`. `shape_unused` is `warning`. `remote_schema_refs` defaults to `allow`.

### Shape definitions

A shape page is ordinary frontmatter, so a misspelled `sh:` key compiles to an inert triple and the constraint it meant to declare never fires. `shape_definition` runs before SHACL and fails the check when a page, or a shape nested in it, breaks a SHACL Core rule: an unknown `sh:` term, a property shape without `sh:path`, a malformed path, or a non-IRI value for an IRI-valued parameter. While any remain as errors, SHACL validation is skipped and a `shacl_skipped` warning says so, because a broken shape makes the SHACL verdict meaningless. A node shape that applies to nothing is reported separately, under `shape_unused`, as a warning by default. Each finding names the route and the key path, for example `In Purchase_Shape: sh:property[0].sh:minCont: …`. Shapes written in RDF (fenced `turtle` blocks and `.ttl` and other RDF files) get the same checks, and their findings name the source and the shape. Findings appear in `wiki check -f json` under the code `shape_definition`. See [SHACL](SHACL.md#shape-page-checks) for the rules.

### JSON Schema frontmatter

Bind schemas on `sh:NodeShape` documents with `wazoo:jsonSchema` and `sh:targetClass`. Type-level schemas apply to every matching page; pages may append extra schemas with their own `wazoo:jsonSchema` (string or list). Local refs resolve under the wiki config root; remote `http(s)` URLs are fetched at check time unless `check.remote_schema_refs` is `deny` or the host is outside `check.remote_schema_hosts` when using `allowlist`. Shape binding documents are excluded from instance validation. See [SHACL](SHACL.md) and [Style Guide](Style_Guide.md#shacl-shapes).

Broken links, filename pattern, and heading style are **not** part of `wiki check` — use [wiki lint](wiki_lint.md).

### Scoped mode (one or more FILE args)

`wiki check path/to/Page.md` (or multiple paths) runs **SHACL and JSON Schema** per file. Route safety, output collisions, and layout frontmatter rules are **full-wiki only**. Cross-document SHACL interactions may only appear in a full-wiki check. Broken links on those pages require `wiki lint` with the same paths.

`--strict` turns warnings into errors in scoped mode too, for example those from [layered rules](#layered-rules).

## Layered rules

Share SHACL property rules across wikis with a named YAML pack. Save this example as `rules/people.rules` under the wiki root. The `.rules` extension keeps packs out of the page list.

```yaml
name: People
shapes:
  role:
    targetClass: schema:Person
    path: schema:jobTitle
    minCount: 1
    in: [Editor, Writer]
    severity: warning
```

List packs in the root `wiki.yml`. Paths resolve from the file that lists them. They must stay inside the wiki root.

```yaml
rules:
  packs: [rules/people.rules]
```

Run `wiki check` from the root. It applies packs in order, then inline `rules.shapes`. Each nested `wiki.yml` or `wiki.yaml` adds rules for that folder and its descendants. It accepts only the `rules` block. Siblings keep their own rules.

This applies to page folders and to every folder between the config root and the pages. A file with either name is configuration, never a page. These fail with `E120`:

- a folder with both names
- another spelling, such as `Wiki.yml`, because only some systems would find it
- below the config root, a full wiki config, a `wiki.json` or a `wiki.toml`
- a rules file outside the wiki root

To keep another wiki's config in such a folder, add its path to `wiki.exclude`, for example `wiki/Team/wiki.yml`.

With `-c site.yml`, a `wiki.yml` beside it that has only `rules` applies on top of `site.yml`. A full `wiki.yml` there is another wiki's config, so it is not read.

Configs inside [installed sources](Wiki_Configuration.md#external-data-sources-sources) are ignored; the root rules apply to their pages. A pack can come from an installed source: after `wiki install`, list its path, such as `.wiki/sources/acm/repo/people.rules`.

For example, add this to `wiki/Editors/wiki.yml` to require the Editor role there.

```yaml
rules:
  shapes:
    role:
      in: [Editor]
      severity: error
```

The shape name identifies the rule across layers. A new rule needs a target class, a property path and a positive minimum count or a nonempty list of allowed strings. Severity defaults to `error`. Later layers inherit omitted fields. They may add rules, raise a minimum, narrow a list or raise a warning to an error.

Changing the target or path, lowering a minimum or severity, or widening a list fails with `E119`. Invalid packs and unknown fields fail with `E120`.

The checker compiles each folder's rules into SHACL property shapes and validates each page's frontmatter on its own. So a rule does not see Turtle blocks, and it does not follow an `rdfs:subClassOf` that another page states: a rule for `schema:Person` skips a page whose type is a subclass. Existing [SHACL](SHACL.md) shapes still run separately. Use those for such cases and for cross-page constraints.

## Finding codes

Both `wiki check` and `wiki lint` prefix built-in findings with a stable code. The last two digits identify the rule. The prefix reflects its severity. For example, a broken link prints `[W211]` by default and `[E111]` with `--strict`.

In JSON, match `findingCode` for a specific severity or `code` for the rule name. Both fields appear in `issues[]` and `documents[].results[]`. Violations of your own SHACL shapes have no text prefix and a null `findingCode`. Use `documents[].results[].sourceShapes[].iri` to identify the shape.

| Rule                    | Error | Warning |
| ----------------------- | ----- | ------- |
| `route_safety`          | E101  | —       |
| `output_collision`      | E102  | —       |
| `missing_metadata`      | E103  | —       |
| `missing_layout_file`   | E104  | W204    |
| `missing_schema_ref`    | E105  | W205    |
| `frontmatter_schema`    | E106  | W206    |
| `shape_definition`      | E107  | W207    |
| `shape_unused`          | E108  | W208    |
| `shacl_skipped`         | E109  | W209    |
| `shacl_system_error`    | E110  | —       |
| `broken_links`          | E111  | W211    |
| `filename_pattern`      | E112  | W212    |
| `headings`              | E113  | W213    |
| `heading_levels`        | E114  | W214    |
| `duplicate_headings`    | E115  | W215    |
| `thematic_breaks`       | E116  | W216    |
| `link_style`            | E117  | W217    |
| `redundant_frontmatter` | E118  | W218    |
| `rule_loosened`         | E119  | —       |
| `rule_invalid`          | E120  | —       |

## JSON output

`wiki check -f json` writes a structured report to **stdout** so editors and CI can tell which document, which frontmatter field, which shape, and which constraint failed without parsing the text report. The text report still goes to stderr, and the exit code is unchanged (1 when the check fails, 0 otherwise).

```json
{
  "version": 1,
  "ok": false,
  "documents": [
    {
      "path": "wiki/CSS.md",
      "route": "CSS",
      "focusNode": "https://wiki.example.org/CSS",
      "conforms": false,
      "results": [
        {
          "code": "shacl_violation",
          "findingCode": null,
          "severity": "error",
          "check": "shacl",
          "message": "Article must have a description.",
          "resultPath": "https://schema.org/description",
          "frontmatterKeys": ["description", "schema:description"],
          "shaclSeverity": "http://www.w3.org/ns/shacl#Violation",
          "sourceConstraintComponent": "http://www.w3.org/ns/shacl#MinCountConstraintComponent",
          "sourceShapes": [
            {
              "iri": "https://wiki.example.org/Article_Shape",
              "route": "Article_Shape",
              "path": "wiki/Article_Shape.md",
              "targetClass": ["https://schema.org/Article"],
              "label": "Article Shape"
            }
          ],
          "value": null,
          "schema": null,
          "instancePath": null,
          "keyword": null
        }
      ]
    }
  ],
  "issues": [
    {
      "code": "shacl_violation",
      "findingCode": null,
      "severity": "error",
      "message": "SHACL Validation Violation in CSS.md: ...",
      "path": "wiki/CSS.md",
      "route": "CSS"
    }
  ]
}
```

- **`version`** is the envelope's format version, currently `1`. New fields can appear without a bump; renaming, removing, or changing the meaning of a field bumps it.
- **`issues`** lists every issue the text report shows, with the same `code`, `severity`, and `message`. Warnings are always included, with or without `-v`.
- **`documents`** groups the document-level issues by page. Each SHACL result and JSON Schema failure gets its own entry in `results`. In scoped mode every `FILE` gets an entry, even when it conforms. In full-wiki mode, only documents with findings are listed.
- **`frontmatterKeys`** are the frontmatter spellings of `resultPath`, resolved through the wiki context. A key the page already uses is listed alone. For a missing field, the list holds the spellings that would satisfy it.
- **`sourceShapes`** names the shape page that declared the failing constraint (SHACL's `sh:sourceShape`), with its `sh:targetClass` and `rdfs:label`. A named `sh:PropertyShape` page is named itself, even when a node shape lists it under `sh:property`. An inline property shape is named by the node shape page that holds it. Blank nodes are never serialized because their labels change between runs. A constraint that has no named shape gives an empty list.
- JSON Schema results (`check: "jsonSchema"`) carry `schema`, `instancePath`, and `keyword`. SHACL results (`check: "shacl"`) carry `resultPath`, `sourceConstraintComponent`, and `value`. A result whose focus node matches no document is listed under a document with `path: null`. It is never dropped.

### Related CI commands

| Command               | Purpose                                              |
| --------------------- | ---------------------------------------------------- |
| `wiki lint --strict`  | Broken links, filename pattern, headings, link style |
| `wiki fmt --check`    | Deno Markdown formatter consistency                  |
| `wiki render --check` | Stale inline SPARQL result blocks                    |
| `wiki link --check`   | Remaining missing-wikilink opportunities             |

`wiki build` runs `wiki lint` then `wiki check` before writing output unless `--no-check`.

## Related

- [Wiki Configuration](Wiki_Configuration.md) — `check.*` severities
- [SHACL](SHACL.md) — shape and JSON Schema binding
- [wiki lint](wiki_lint.md) — convention lane
- [Style Guide](Style_Guide.md)

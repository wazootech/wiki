# Changelog

## Unreleased

### Added

- `wiki impact <page>` lists dependent pages. Use `--depth` to limit the search.

- `wiki check` combines reusable SHACL rule packs and nested `wiki.yml` or
  `wiki.yaml` rules. A child can tighten a rule but cannot weaken it.

- `wiki init` writes `AGENTS.md` when missing. Pass `--no-agents` to skip it.

### Changed

- **Breaking: a `wiki.yml` or `wiki.yaml` below the config root is now
  configuration, not a page.** This covers page folders and every folder between
  the config root and the pages. The file may contain only `rules:`. `wiki check`
  fails with `E120` for a full wiki config there, for `wiki.json` or
  `wiki.toml`, for another spelling such as `Wiki.yml`, and for a folder with
  both `wiki.yml` and `wiki.yaml`. In the config root, it fails for the last two.
  - To keep such a file, add its path to `wiki.exclude`, for example
    `exclude: [wiki/Team/wiki.yml]`. Other pages in the folder are still checked.
  - If the file was a page, rename it.
  - With `input: ["."]`, the config in the root is no longer a page either, so
    `wiki export` leaves out its triples.

- `wiki edit` and `wiki file` reject a change that turns a warning on a page
  into an error, for example by moving it to a folder with stricter rules.

- `wiki check` and `wiki lint` show stable finding codes in text and JSON.
  Use `wiki lint --json` to read the report in scripts.

- `--strict` now treats configuration and graph warnings as errors.

- `wiki export` now calls its default format `json` and accepts
  `application/json`. For one release cycle the CLI still accepts `-f dict`
  and warns on stderr. Use `-f json` for identical output without the warning.
- **Breaking TypeScript change.** When you upgrade, replace `"dict"` with
  `"json"` in `ExportFormat` values and comparisons. `ExportFormat` no longer
  includes `"dict"`, and `normalizeExportFormat("dict")` returns `"json"`.
  The CLI grace period does not apply to these changes.
  See [#464](https://github.com/wazootech/wiki/issues/464).

### Fixed

- SPARQL queries through `wiki query`, the TypeScript API, MCP, and the HTTP
  endpoint use the wiki's configured prefixes by default. A query can override
  them with its own `PREFIX` declarations.

## 0.7.4 — 2026-12-02

The first release of the npm package `@wazootech/wiki`. It replaces
`wazootech-wiki` on npm and `@wazoo/wiki` on JSR, which get no more versions. The
PyPI package (`wazootech-wiki`) and the standalone binaries keep their names.

### Migration

- **npm and Bun:** run `npm uninstall -g wazootech-wiki`, then
  `npm install -g @wazootech/wiki`. Both install the `wiki` command, so remove
  the old package first.
- **Deno:** replace `jsr:@wazoo/wiki/cli` with `npm:@wazootech/wiki`. From 0.7.3,
  `wiki upgrade` does this for a global command.
- **As a library:** install `@wazootech/wiki` from npm and replace
  `jsr:@wazoo/wiki` with `@wazootech/wiki`, and `jsr:@wazoo/wiki/theme` with
  `@wazootech/wiki/theme`. The exports are the same.

### Added

- The npm package now has the library (`@wazootech/wiki`) and the theme functions
  (`@wazootech/wiki/theme`) as well as the `wiki` command.

### Changed

- The npm package needs Node.js 22 or newer. It was 18.
- The query engine is `@wazootech/sparql-engine` 0.5.8 (was `@wazoo/sparql-engine`
  0.5.6), the reasoner is `@wazootech/reasoner` 0.4.4 and the parser is
  `@wazootech/linked-markdown` 0.1.1.

## 0.7.3 — 2026-12-02

The last release under the names `@wazoo/wiki` on JSR and `wazootech-wiki` on
npm. Later versions are on npm as `@wazootech/wiki`. The PyPI package
(`wazootech-wiki`) and the standalone binaries keep their names.

### Changed

- `wiki upgrade` looks for new versions on npm, under the new name. A global Deno
  command is upgraded in place, also when it was installed from JSR. An npm or
  Bun install of `wazootech-wiki` gets the commands that replace it with
  `@wazootech/wiki`. Earlier versions only look on JSR, so they will never hear
  of a version after this one.
- `wiki upgrade` no longer asks "Upgrade now?" when it can't replace the install.
- `@wazoo/sparql-engine` bumped from 0.5.1 to 0.5.6 and `@wazoo/reasoner` from
  0.4.2 to 0.4.3. Some queries return corrected results, mainly with dates,
  decimals, aggregates and `VALUES`, and queries that SPARQL forbids are now
  rejected.

### Fixed

- Running the JSR package on Node.js no longer aborts on Windows after commands
  such as `fmt`.
- A query that puts `PREFIX` or `BASE` on the same line as the query runs
  instead of failing with "Could not determine SPARQL query form".

## 0.7.2 — 2026-11-28

Wiki has moved from Deno to Bun. The commands behave as before; how each package
runs has changed.

### Changed

- The `wazootech-wiki` npm package runs on Node.js 18 or newer, and on Bun,
  instead of starting a bundled Deno. It no longer downloads anything on first
  use (0.7.1 fetched several hundred packages then), and it works on musl Linux.
- The standalone binaries and PyPI wheels are compiled with Bun. macOS now needs
  version 13 or newer. The binaries don't read `.env` or `bunfig.toml` from the
  folder they run in.
- `@wazoo/wiki` is developed, tested and published to JSR with Bun, and still
  runs on Deno. `jsr.json` replaces `deno.json`.
- The formatter plugins ship inside the engine, so `wiki fmt` no longer reads
  them from npm packages.
- `wiki upgrade` tells npm and Bun installs how to update.

### Removed

- The npm package's `createWikiCommand` export, which started the bundled Deno.
  The package ships the `wiki` command only.

### Fixed

- On Node.js before 21, deriving page dates no longer needs the `navigator`
  global.
- Looking up Git dates for a page in a directory that doesn't exist yet no
  longer turns derived Git dates off for the rest of the process.

## 0.7.1 — 2026-11-27

### Added

- `wiki build --public` builds only pages marked `wazoo:visibility: public`.
  Pages are private by default, and the build fails if a public page links to a
  private one or an asset, or contains a query block.
- Whole-site server-side auth gateway for private hosted wikis
  ([#48](https://github.com/wazootech/wiki/issues/48)). `wiki auth hash` creates
  bcrypt password hashes, and `wiki auth serve` serves an already-built site
  behind the gateway. `site.auth` is opt-in and supports local password accounts
  and Cloudflare Access JWT verification. Generated static output is unchanged,
  so GitHub Pages deployments remain public.

### Fixed

- The Cloudflare Access provider now checks `iss` and `nbf`, refreshes signing
  keys when it sees an unknown key ID, and identifies service tokens by
  `common_name`. `site.auth.audience` is the application's AUD tag, not the site
  URL as the docs previously showed.
- Local auth rejects `next` redirects containing backslashes or control
  characters, marks cookies `Secure` behind a TLS-terminating proxy, keeps the
  CSRF token across page loads, and no longer lets a spoofed `X-Forwarded-For`
  or parallel requests bypass the sign-in rate limit.

### Changed

- OWL 2 RL inference now runs on
  [`@wazoo/reasoner`](https://github.com/wazootech/reasoner) 0.1.0 instead of
  `rdfjs-inference-engine`, wired in `src/wiki/infer.ts`
  ([#418](https://github.com/wazootech/wiki/pull/418)). Inferred triples are
  identical to the old engine on the bench-1e3, docs, micro, and owl-nosame
  corpora; the `owl` corpus yields 2 extra triples (eq-rep on an ontology
  triple). The W3C OWL 2 RL suite passes 81 of 90, and the 4 genuine "conclusion
  not entailed" failures also fail on the old engine.
- `@wazoo/reasoner` bumped from 0.1.0 to 0.4.0. `src/wiki/infer.ts` uses only
  `add`, `run` and `closure("application")`. 0.3.0 no longer derives
  `owl:differentFrom` between distinct literals, and 0.4.0 treats equal-valued
  numeric and boolean literals as one `owl:sameAs` class, so the application
  view can gain copies such as `ex:a ex:p "1.0"^^xsd:decimal` beside
  `"1"^^xsd:integer`. Named graphs default to per-graph, which does not change
  default-graph input. The W3C OWL 2 RL suite now passes 88 of 90. `bench:shacl`
  at 1M quads shows no measurable difference between 0.1.0 and 0.3.0 (98.7 s and
  95.6 s vs 101.7 s and 85.0 s); 0.4.0 was not benchmarked.
- `@wazoo/reasoner` bumped from 0.4.0 to 0.4.1, a performance-only release:
  rules whose other premises have no live facts are skipped
  ([wazootech/reasoner#40](https://github.com/wazootech/reasoner/pull/40)), and
  `propertyChainAxiom` no longer chains over the reasoner's own skolem chain
  lists
  ([wazootech/reasoner#42](https://github.com/wazootech/reasoner/pull/42)).
  Output is byte-identical; the reasoner's 1M-triple bench went from about 90 s
  and 3.1 GB to 48 s and 2.3 GB.
- Measured effect (`bench:shacl`, main vs branch): `loadGraph` is 1.6x faster at
  100k and 1M quads with 18-40% less peak RSS. On sameAs-heavy synthetic graphs
  the old engine was quadratic (18 s at 1k triples, 71 s at 2k); the new one
  takes 97 ms and 264 ms, though it is still superlinear
  ([wazootech/reasoner#5](https://github.com/wazootech/reasoner/issues/5)).
- `@wazoo/sparql-engine` bumped from 0.4.4 to 0.5.1 and `@wazoo/reasoner` from
  0.4.1 to 0.4.2 (which depends on sparql-engine `^0.5.1`), so the resolved
  graph holds one copy of sparql-engine instead of two
  ([wazootech/workspace#50](https://github.com/wazootech/workspace/issues/50)).
  Both pins stay exact. No source change was needed; the Turtle parse and
  `dataFactory` calls in `src/wiki/rdf.ts` and `src/wiki/format.ts` and the
  `Reasoner` calls in `src/wiki/infer.ts` behave as before.

### Removed

- The baked rule profile `src/wiki/owl2rl_rules.ts`, its generator
  `scripts/bake_owl2rl_rules.ts` and test `tests/bake_owl2rl_rules_test.ts`, the
  `bake:rules` task, and the internal helpers `isOntologyTriple` and
  `mayDeriveSameAs`. None were exported from `mod.ts`.

## 0.7.0 — 2026-10-14

### Added

- `@wazoo/wiki/theme` exports `buildThemedSite`, a whole-site build driver that
  owns the page walk, the page shell (table of contents, infobox, backlinks,
  categories, metadata panels), `%wiki.*%` substitution, the output tree, and
  asset copying, so a theme supplies only its layouts, its token values, and its
  highlighter ([#409](https://github.com/wazootech/wiki/issues/409)).
  `escapeHtml`, `safeJson`, and `substitute` are exported alongside it to
  compose token values. This repository's own `docs/build.ts` is now a 93-line
  theme over the driver, down from 791 lines, and builds byte-identical output.
- `renderLayout` and `renderPageLayout` accept an `extraTokens` map for a theme
  that computes layout slots itself, instead of reimplementing the substitution
  loop ([#407](https://github.com/wazootech/wiki/issues/407)). The three
  built-in slots remain the default; a key that collides with a built-in slot
  wins, values are inserted verbatim, and an unknown `%wiki.*%` spelling is left
  in place.

### Changed

- Documentation: the H1 is the page headline — repeating it as `headline`
  frontmatter is redundant — and this repository's docs wiki enables
  `lint.redundant_frontmatter` after removing the 74 repeated keys
  ([#401](https://github.com/wazootech/wiki/issues/401)).
- Documentation: the template registry names the single `wikipedia` template;
  the eleven retired template paths no longer resolve
  ([#411](https://github.com/wazootech/wiki/issues/411)).

### Fixed

- `wiki file new` no longer writes a `headline` frontmatter key that only
  repeats the H1 it just wrote and would then be flagged by
  `lint.redundant_frontmatter`
  ([#402](https://github.com/wazootech/wiki/issues/402)). `name`, `schema:name`,
  and a headline that differs from the H1 are kept.

## 0.6.0 — 2026-10-11

### Added

- The graph derives document metadata instead of requiring authors to repeat it
  ([#318](https://github.com/wazootech/wiki/issues/318)): every typed document
  gets `schema:headline` from the plain text of its first ATX `# H1` (outside
  fenced code), and `schema:dateCreated` / `schema:dateModified` from the oldest
  and newest committer times `git log --follow` reaches, as UTC `xsd:dateTime`
  to the second. Renames are followed; nothing is fetched. With no usable
  history (no Git, untracked, no commit) both dates are the file's modification
  time. An explicit frontmatter value for the same predicate IRI always wins,
  derived values are never written to source files, and no shape requires them.
- `wiki fix [FILES...]` removes frontmatter that exactly repeats a derived value
  ([#319](https://github.com/wazootech/wiki/issues/319)). It previews by default
  (`--dry-run` is the explicit spelling, `-v` names each field) and writes only
  with `--apply`, through the validated, atomic `Wiki.edit()` path. It cuts only
  the removed entries' lines, keeping comments, key order, quoting, line
  endings, and the body byte for byte. Library: `Wiki.fix()`.
- `wiki export` includes the derived values: the RDF and JSON-LD formats carry
  them as the graph does, and `dict` adds each one the frontmatter does not set
  under its `schema:` key. `wiki file show` reports them in new `derived` and
  `dateSource` fields (and a `derived:` text section) while `frontmatter` stays
  exactly as written; `--field schema:headline` falls back to the derived value.
- Lint rule `lint.redundant_frontmatter` reports the same exact repeats. It is
  `off` by default: a wiki that repeats its H1 as `headline` (as this one does)
  would otherwise fail `lint --strict` on most pages.
- `@wazoo/wiki/theme` (`src/wiki/theme.ts`) is a public entrypoint for building
  custom static sites: `buildSite`, `buildStaticSite`, the Markdown and layout
  renderers, and the asset, path, and link helpers, re-exported from the engine.
  It restores the site-build surface the retired Python library exposed, so a
  theme is a TypeScript program instead of a deep import into engine internals.
  The repository's own docs theme, `docs/build.ts`, now imports only this
  surface ([#398](https://github.com/wazootech/wiki/issues/398)).

### Changed

- A SHACL shape that requires `schema:headline` is now satisfied by a page's H1
  alone, and a page without `schema:dateCreated`/`dateModified` now has them.
  Shapes that previously failed on a missing headline may now pass; a
  `sh:closed` shape that does not allow these properties will now report them.
- The disk graph cache (`--cache`) is keyed on the Git `HEAD` as well as the
  file manifest, so a new commit invalidates derived dates.

## 0.5.0 — 2026-10-11

### Changed

- `wiki init --template <name>` resolves starter templates under `templates/` in
  the [wiki-templates](https://github.com/wazootech/wiki-templates) monorepo,
  falling back to the legacy root layout while the transition is in flight. The
  relocation of the templates themselves is tracked in
  [wazootech/wiki-templates#57](https://github.com/wazootech/wiki-templates/issues/57).

### Fixed

- The install docs, README, and skill no longer say npm, JSR, PyPI, or the
  standalone binaries are "not published yet"; the README names all six release
  targets and drops the stale `wiki upgrade` deferral section
  ([#390](https://github.com/wazootech/wiki/issues/390)).
- The documented `Wiki` method list matches the class (`format`, not `fmt`;
  `mcp` and `upgrade` are CLI commands; `edit`, `show`, `refs` added), and a
  test fails when a documented name stops existing
  ([#391](https://github.com/wazootech/wiki/issues/391)).
- `Wiki_Configuration` says `wiki init` omits `assets`, and describes which link
  forms `broken_links` accepts
  ([#392](https://github.com/wazootech/wiki/issues/392)).

## 0.4.1 — 2026-10-11

### Fixed

- The link audit no longer reports valid CommonMark as broken, which `--strict`
  turned into a failing exit. A link with a title (`[a](Page.md "Title")`), an
  angle-bracketed destination (`[a](<Page.md>)`), or a `scheme://` or `//host`
  URL (`ftp://`, `obsidian://`) now resolves like its plain form; a titled link
  is also counted as a backlink and kept, title and all, when `wiki file mv`
  rewrites it. A `#top` link needs no heading. Links inside a `~~~` fence or an
  HTML comment are skipped like those inside a backtick fence. `wiki init` no
  longer writes an explicit `assets: [assets]` into the config it scaffolds
  ([#376](https://github.com/wazootech/wiki/issues/376)).

- A site-root-relative link (`[a](/wiki/Guides/Setup/)`) is checked against the
  page that `site.base_url` and `site.url_style` map it to, instead of being
  reported as a non-existent document. A link whose route is missing, or that
  names a missing heading, is still reported
  ([#376](https://github.com/wazootech/wiki/issues/376)).

## 0.4.0 — 2026-10-11

### Added

- `wiki mcp --allow-write` lists page-edit tools that wrap `wiki edit`:
  `wiki_edit_apply` plus single-op `wiki_page_create`, `wiki_page_set_field`,
  `wiki_page_patch`, `wiki_page_move` and `wiki_page_delete`. Each defaults to a
  dry run, returns the `wiki edit --json` report, and reports rejections and
  `expect` conflicts as `isError` results instead of JSON-RPC errors. Without
  the flag the server stays read-only, and `wiki_page_show` and `wiki_page_refs`
  are listed either way ([#356](https://github.com/wazootech/wiki/issues/356)).

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- Inference no longer copies numeric literals between pages. The bundled OWL 2
  RL `dt-eq` rule treated `1` (`xsd:integer`) and `1.00` (`xsd:double`) as the
  same value, so each page holding one also gained the other, and a page with
  `price: 1.00` failed `sh:maxCount 1` in a whole-wiki `check`. The rule is no
  longer loaded ([#367](https://github.com/wazootech/wiki/issues/367)).
- A link inside a fenced code block is code, not a link: `lint` no longer
  reports it as broken, and the backlink index, `wiki file refs`, and the
  `wiki file mv` and `wiki file rm` rewrites no longer count or rewrite it.
  Inline code was already treated this way, and the link-style lint already
  skipped fences ([#362](https://github.com/wazootech/wiki/issues/362)).
- `lint --strict` and `check --strict` no longer fail a fresh `wiki init`. A
  configured asset directory that does not exist is no longer a finding (a link
  into it is still reported per link), and the `init` template leaves `assets`
  to its default, `["assets"]` when that directory exists
  ([#376](https://github.com/wazootech/wiki/issues/376)).

## 0.3.0 — 2026-10-11

### Added

- A semantics-aware write interface, so agents change a wiki through validated
  edits instead of hand-written Markdown
  ([#353](https://github.com/wazootech/wiki/issues/353),
  [#355](https://github.com/wazootech/wiki/issues/355)). `wiki edit` takes a
  batch of ops as JSON (`create`, `replace`, `set`, `patch`, `move`, `delete`),
  runs `check` and `lint` on the proposed tree before anything is written,
  rejects only findings the edit introduces, and writes every file or none
  (rollback is in-process, so a hard kill mid-write can leave a partial edit).
  The single-file verbs are grouped under `wiki file`: `wiki file new`,
  `wiki file set`, `wiki file patch`, `wiki file mv`, and `wiki file rm` build
  one-op edits, and `wiki file show` and `wiki file refs` are the read side.
  They act on wiki document files only (`.md`, `.yaml`, `.yml`, `.json`,
  `.toml`). Nothing is written without `--apply`. In process, the same
  operations are `Wiki.edit()`, `Wiki.show()`, and `Wiki.refs()`.
- Exit code `3` means a conflict: an op's `expect` hash (from `wiki file show`)
  no longer matches the file, so another writer changed it and nothing was
  written. `0`, `1`, and `2` keep their meanings.

## 0.2.3 — 2026-10-10

### Added

- `wiki.allow_unknown_keys: true` accepts unknown top-level config keys instead
  of failing at load. It defaults to `false`, so typos are still caught, and
  unknown keys inside a wiki block are rejected either way.
  ([#129](https://github.com/wazootech/wiki/issues/129))

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- Large TriG named graphs load in linear time. `@wazoo/sparql-engine` 0.4.3
  parsed a `<g> { ... }` block in quadratic time (8,000 quads took ~19 s), so
  RDF data files with big named graphs were slow to index. The pin moves to
  0.4.4.
  ([sparql-engine#175](https://github.com/wazootech/sparql-engine/issues/175))
- The PyPI release uploads the platform wheels before the binary-less
  `py3-none-any` fallback. Uploaded fallback-first, an install in the seconds
  while an upload was in flight could see only the fallback, take it on a
  platform that has a wheel, and get a `wiki` that fails with "no Wiki binary
  for this platform". A re-run of the job now finishes an upload that stopped
  partway instead of skipping the version, and the job checks that all 7 wheels
  are listed.

## 0.2.2 — 2026-10-09

### Added

- `check.shape_definition` and `check.shape_unused` also lint shapes written in
  RDF: fenced `turtle` blocks and RDF data files under `wiki.input` (`.ttl`,
  `.trig`, `.nt`, `.nq`, `.rdf`, `.xml`, `.jsonld`). The rules are the same as
  for frontmatter shape pages, applied to the triples; a finding names the
  source and the shape (an IRI, or the triples that reach a blank node from
  one). Shapes from installed sources are still not linted.
  ([#342](https://github.com/wazootech/wiki/issues/342))

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- A fenced `turtle` block with a nested blank-node property list, such as
  `sh:property [ sh:path [ sh:inversePath ex:knows ] ; sh:minCount 1 ]`, now
  links the outer node. `@wazoo/sparql-engine` 0.4.2 linked the inner one, so
  the property shape lost its path and the constraint silently stopped applying.
  The pin moves to 0.4.3.
  ([sparql-engine#210](https://github.com/wazootech/sparql-engine/issues/210))

## 0.2.1 — 2026-10-09

Published to JSR. 0.2.0 was published to JSR only, from `main`, and had the
`wiki fmt` JSR crash fixed below. npm, PyPI and the standalone binaries go
straight from 0.1.23 to the first tagged 0.2.x release.

### Breaking

- The Python engine and its Python-only tests/build/release tooling are retired.
  The `wazootech-wiki` npm package keeps its name and `wiki` command, but runs
  the Deno/TypeScript engine without requiring Python or a system Deno
  installation.
- **Breaking:** `wazootech-wiki` on PyPI changes from a Python engine to the
  native Wiki CLI at 0.2.0, shipped the way ruff and uv ship: one wheel per
  platform (Linux glibc 2.27+, macOS 12+, and Windows, each on x64 and ARM64)
  embeds the `deno compile` standalone binary and installs it as `wiki`, with no
  Deno, Node.js, or download step. A binary-less `py3-none-any` fallback wheel,
  for musl Linux and other platforms without a binary, runs a standalone
  `wazootech-wiki` from `PATH`. A small typed Python API (`wiki.run`) runs the
  binary, and `wiki upgrade` on a pip-installed binary points at
  `pip install -U wazootech-wiki`. The 0.1.x Python library API is removed.
  ([#324](https://github.com/wazootech/wiki/issues/324),
  [#325](https://github.com/wazootech/wiki/issues/325))
- **Breaking:** the npm package's class-based Node.js SDK is removed. Its
  entrypoint is now the runtime/bootstrap API (`src/runtime.ts`:
  `createWikiCommand`, `getDenoExecutable`, `WikiSetupError`), which locates the
  bundled Deno runtime and builds the CLI invocation. TypeScript callers embed
  `@wazoo/wiki` instead of constructing a `Wiki` object through npm.
- The `fmt:` configuration now uses native Deno/dprint options (`textWrap`,
  `lineWidth`, `newLineKind`). The old `wrap`, `end_of_line`, and `extensions`
  keys, TOML pointers, and `.mdformat.toml` discovery are not supported. An
  unknown `fmt:` key is rejected with the accepted surface named; the engine
  does not guess a replacement for a key it no longer accepts.
- RDF/XML input remains supported; RDF/XML serialization is deferred. `export`
  and metadata negotiation return a clear unsupported-format result instead of
  substituting another RDF format.

### Migration

The `fmt:` key moves and the npm SDK removal are breaking. The engine
deliberately does **not** print a per-key rename hint when it rejects an unknown
key — such tables drift from the schema and often suggest the wrong target — so
the moves are recorded here instead.

- In `fmt:`, replace `wrap` with `textWrap` (`always` | `maintain` | `never`),
  `end_of_line` with `newLineKind` (`auto` | `crlf` | `lf`), and `number` with
  `lineWidth` (a positive integer).
- Delete the `fmt:` key `extensions`. dprint applies formatting to the whole
  tree, so restricting formatting to a file list has no equivalent.
- Delete `fmt.mdformat`, `.mdformat.toml` discovery, and the TOML pointer forms
  of these settings; `wiki.yaml` is the only source.
- PyPI consumers: `pip install wazootech-wiki` (0.2.0+) still installs a `wiki`
  command, now the native binary built from the Deno engine. On musl Linux
  (Alpine) no wheel carries a binary; put a standalone `wazootech-wiki` on
  `PATH` there. Python code that imported the 0.1.x engine
  (`from wiki import Wiki`, `wiki.audit`, and so on) has no 0.2.0 equivalent;
  call the CLI through `wiki.run([...])`, which returns a typed `WikiResult`, or
  pin `wazootech-wiki<0.2` to stay on the frozen Python engine. Version 0.1.23
  receives no further fixes. See the Python API Reference.
- npm consumers that constructed a `Wiki` object replace it with a
  `createWikiCommand(...)` / `getDenoExecutable()` call, or embed `@wazoo/wiki`
  directly.

### Added

- `wiki check` lints SHACL shape pages before validating with them
  (`check.shape_definition`, default `error`). A misspelled `sh:` key, type, or
  value, a property shape without `sh:path` (or a node shape with one), a
  malformed property path (including a one-path `sh:alternativePath` and a path
  CURIE with an undeclared prefix), a non-IRI value for an IRI-valued parameter,
  and an invalid `sh:nodeKind` each fail the check, naming the route and the key
  path, and SHACL validation is skipped (with a `shacl_skipped` warning) until
  they are fixed. The vocabulary is generated from the SHACL namespace document.
  Findings appear in `wiki check -f json` under the code `shape_definition`. A
  node shape page that has no target and no referrer is reported separately
  under `check.shape_unused`, default `warning`. **Upgrade note:** because
  `shape_definition` defaults to `error`, an existing wiki whose shape pages
  contain a typo that previously passed silently now fails `wiki check`; fix the
  reported key, or set `check.shape_definition: warning` while you do.
  ([#306](https://github.com/wazootech/wiki/issues/306))
- `wiki check -f json` (alias `--json`) writes a structured report to stdout,
  versioned by a top-level `version` field (currently `1`). For each failing
  document it gives the field (`resultPath` plus `frontmatterKeys`), the
  constraint component, the named source shape, and the message. JSON Schema
  failures carry their schema and instance path. The text report and exit codes
  are unchanged. ([#310](https://github.com/wazootech/wiki/issues/310))

### Changed

- Wiki path traversal and manifest ordering use native TypeScript string
  ordering rather than Python `pathlib` component ordering. A file and directory
  sharing a name prefix can reorder the cache manifest without changing graph
  content.
- The engine is a Deno/TypeScript package configured as `@wazoo/wiki` for JSR.
  It publishes whenever a new version reaches `main`, gated on the
  `JSR_PUBLISH_ENABLED` repository variable; a tag is not required.
- Python's string emulation is gone. The `pyRepr` / `pyStr` / `pyTypeName` /
  `pyStrip` / `pyCasefold` / `pyIsUpper` / `pyIsLower` / `pyIsDigit` /
  `pySplitWhitespace` / `pyStripChars` / `pySortStrings` / `pyTruthy` helpers
  and their `pystr.ts` / `pyrepr.ts` modules are replaced by native TypeScript:
  diagnostics render values with `JSON.stringify`, whitespace handling uses
  JavaScript's own whitespace class and line terminators, and the case/digit
  predicates use Unicode property escapes. This changes the wording of some
  diagnostics — `got 'maybe'` is now `got "maybe"`, and `[1, 2]` is now `[1,2]`
  — and the JSON Schema oracle replay now compares the verdict and instance
  paths rather than byte-identical message text.
  ([#330](https://github.com/wazootech/wiki/issues/330))
- Config validation failures report natively (`1 problem in SiteConfig`,
  `wiki.links.severity: expected error, warning, or off`) instead of reproducing
  pydantic's envelope: the per-error
  `[type=..., input_value=..., input_type=...]` suffix, the
  `errors.pydantic.dev` link, and pydantic's vocabulary (`Field required`,
  `Extra inputs are not permitted`). The verdict, field paths, and exit codes
  are unchanged.
- The Deno-rewrite ADR is retired in favour of the decision record in
  `CONTEXT.md`, which already carried the same architecture, dependency choices,
  deferred RDF/XML output, and transition gates. The ADR was a second copy of
  that record and had drifted from the code.
- The release workflow builds standalone `deno compile` binaries for Linux x64,
  Windows x64, and macOS ARM64; release assets are individual executables with
  `SHA256SUMS`.

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- `wiki fmt` no longer crashes with
  `Import "dprint-plugin-yaml/package.json" not a dependency` when the CLI runs
  from JSR (`deno run jsr:@wazoo/wiki/cli`). JSR rewrites bare specifiers in
  import statements on publish but not in `import.meta.resolve` arguments, so
  the YAML plugin is now resolved by its full `npm:` specifier, pinned to
  `deno.json` by a test.
- Lists nested in frontmatter compile per the SHACL and RDF specs instead of one
  stringified literal. `sh:in`, `sh:languageIn`, `sh:ignoredProperties`,
  `sh:and`, `sh:or`, `sh:xone`, and `sh:alternativePath` become SHACL lists; a
  list under `sh:path` or another path parameter is a sequence path, and a
  one-member list stays a predicate path; any other nested list repeats the
  predicate. Shape extraction keeps every cell of a list nested in a list.
  ([#305](https://github.com/wazootech/wiki/issues/305))
- `wiki update` now works for unpinned git sources: the cache clone is detached
  before fetching so git no longer refuses to update its own checked-out branch,
  and the working tree is re-checked-out afterward.
  ([#298](https://github.com/wazootech/wiki/issues/298))
- `wiki remove` no longer crashes on Windows when read-only git object files
  block cache deletion, and it removes the cache first so a failure leaves
  `wiki.yml` and `wiki.lock` consistent.
  ([#299](https://github.com/wazootech/wiki/issues/299))

## 0.1.23 — 2026-09-04

### Changed

- Renamed the `--wiki-inputs` CLI flag to `--input` and the `wiki.inputs` config
  key to `wiki.input` (the TypeScript SDK option is now `input`). **Migration:**
  rename `wiki.inputs` to `wiki.input` in existing `wiki.yml` files and update
  `--wiki-inputs` / `wikiInputs` usages.
  ([#227](https://github.com/wazootech/wiki/issues/227))

## 0.1.22 — 2026-09-04

### Added

- `wiki init --template` scaffolds new wikis from the
  [wiki-templates](https://github.com/wazootech/wiki-templates) monorepo.
  ([#233](https://github.com/wazootech/wiki/issues/233))
- `i` alias for the `wiki install` subcommand.
  ([#265](https://github.com/wazootech/wiki/pull/265))
- Query-first wiki MCP server (`wiki mcp`), documented in
  `docs/wiki/wiki_mcp.md`.
  ([#209](https://github.com/wazootech/wiki/issues/209))
- TypeScript SDK methods for `install`, `update`, `remove`, `mcp`, and
  `graphList`, with CLI option types generated from the Pydantic
  `COMMAND_MODELS`. ([#283](https://github.com/wazootech/wiki/pull/283),
  [#287](https://github.com/wazootech/wiki/pull/287))
- wiki-sync skill for Git-anchored code-wiki maintenance.
  ([#247](https://github.com/wazootech/wiki/pull/247))

### Changed

- The CLI↔TypeScript mirror contract is now enforced in CI: every CLI command
  and `--flag` must have a corresponding SDK method and option.
  ([#288](https://github.com/wazootech/wiki/pull/288))
- Memory orchestration moved to a GitHub Actions cron.
  ([#263](https://github.com/wazootech/wiki/pull/263))
- Docs reorganized: `Wiki_CLI`/`Wiki_Subcommand_*` pages renamed to
  `wiki`/`wiki_*`, and template references point at the wiki-templates monorepo.
  ([#223](https://github.com/wazootech/wiki/issues/223),
  [#242](https://github.com/wazootech/wiki/issues/242))
- Pre-commit hook runs prettier on staged files; LF line endings enforced via
  `.gitattributes`.

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- `wiki init` on non-interactive stdin no longer hangs on the namespace prompt;
  it scaffolds an empty wiki instead.
  ([#289](https://github.com/wazootech/wiki/pull/289))
- Sphinx docs fail the build on any warning; typedoc fails on undocumented
  public API. ([#285](https://github.com/wazootech/wiki/pull/285),
  [#284](https://github.com/wazootech/wiki/pull/284))
- Markdown formatting fixes applied with `wiki fmt`.
  ([#230](https://github.com/wazootech/wiki/pull/230))

## 0.1.21 — 2026-07-12

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- Preserve title-cased file-derived graph URIs so `wiki:` CURIE references match
  Wikipedia-style filenames, and keep nested frontmatter blank nodes
  collision-safe with RDFLib `BNode` instances.
  ([#215](https://github.com/wazootech/wiki/issues/215))
- Use the standard `macos-13` Intel runner for standalone release builds so the
  release workflow starts reliably.

## 0.1.19 — 2026-07-01

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- `datetime.datetime` values are now correctly serialized as `xsd:dateTime`
  instead of `xsd:date`. ([#172](https://github.com/wazootech/wiki/issues/172),
  [#176](https://github.com/wazootech/wiki/pull/176))
- Removed redundant `"markdown"` / `"obsidian"` values from `_LINK_STYLES`
  (legacy aliases remain supported via `_LEGACY_LINK_STYLE_MAP`).
  ([#174](https://github.com/wazootech/wiki/issues/174),
  [#178](https://github.com/wazootech/wiki/pull/178))
- Deduplicated `_LINK_STYLES` and `_LEGACY_LINK_STYLE_MAP` constants between
  `wiki_config.py` and `init.py` — the latter now imports from the former.
  ([#171](https://github.com/wazootech/wiki/issues/171),
  [#178](https://github.com/wazootech/wiki/pull/178))
- Silently swallowed exceptions in `parser.py` (`document_data_from_path`,
  `frontmatter_from_path`, `split_document_body`) now log at debug level.
  ([#173](https://github.com/wazootech/wiki/issues/173),
  [#179](https://github.com/wazootech/wiki/pull/179))
- `InitOptions.graph_implicit_types_policy` now validates against
  `{"fallback", "append"}` instead of accepting any string.
  ([#175](https://github.com/wazootech/wiki/issues/175),
  [#180](https://github.com/wazootech/wiki/pull/180))

### Added

- `wiki install` command — fetch and lock external git sources declared in
  `sources:` block of `wiki.yml`. With a URL argument, adds the source to
  wiki.yml first. Supports `#ref` pinning.
  ([#148](https://github.com/wazootech/wiki/issues/148),
  [#164](https://github.com/wazootech/wiki/pull/164))
- `wiki remove` command — remove a source from wiki.yml, its `.wiki/sources/`
  cache, and wiki.lock. ([#164](https://github.com/wazootech/wiki/pull/164))
- `wiki update` command — check locked sources for newer commits and update
  wiki.lock. Supports `--dry-run` and per-source filtering.
  ([#164](https://github.com/wazootech/wiki/pull/164))
- `sources:` config block in wiki.yml — declare external git repos with optional
  `ref` (branch/tag/commit) and `path` (subdirectory). Validated with
  `extra=forbid` like all other blocks.
  ([#148](https://github.com/wazootech/wiki/issues/148))
- `wiki.lock` lockfile — machine-authored JSON recording resolved commit SHAs
  for reproducible builds.
  ([#148](https://github.com/wazootech/wiki/issues/148))
- Resolved source paths auto-appended to `wiki.inputs` in `Wiki.load()` so
  graph, check, and build pipelines pick them up transparently.
- `wiki install` now accepts GitHub `owner/repo` shorthand —
  `wiki install EthanThatOneKid/solar-system-wiki` expands to the full
  `https://github.com/EthanThatOneKid/solar-system-wiki.git` URL automatically.
- `wiki init` now scaffolds a `.gitignore` that excludes `.wiki/` (source cache)
  and `_site/` (build output).
- **Recursive (transitive) dependency resolution** — `wiki install` reads each
  cloned source's `wiki.yml` to discover its own `sources:` block, recursively
  fetching and locking transitive dependencies. Circular dependency chains are
  detected and raise an error. Name-and-ref conflicts are detected and raise an
  error.
- **Lockfile v2** — `LockedSource` now tracks `required_by: list[str]` recording
  which sources depend on each entry (empty for top-level sources declared in
  the root `wiki.yml`). Backward-compatible: v1 lockfiles load with
  `required_by` defaulting to `[]`.
- **Orphan cleanup on `wiki remove`** — when a source is removed, transitive
  sources that are no longer required by any remaining top-level source are
  automatically cleaned up (cache and lockfile entry removed), cascading through
  the dependency tree.
- **Transitive re-sync on `wiki update`** — after fetching new commits,
  `wiki update` re-discovers each source's declared transitive dependencies.
  Newly declared sources are installed and locked; orphaned sources are reported
  as warnings (not auto-removed).

### Dependency

- Added `ruamel.yaml` for comment-preserving YAML writes when
  `wiki install`/`wiki remove` edits wiki.yml.

## 0.1.18 — 2026-06-28

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- `wiki upgrade` no longer fails when `wiki.yml` contains legacy
  `link.style: markdown` or `link.style: obsidian`. Old values are now accepted
  and automatically mapped to `standard` and `wikilink` respectively, with a
  deprecation warning. ([#134](https://github.com/wazootech/wiki/issues/134))

## 0.1.17 — 2026-06-28

### Added

- `wiki --version` flag prints the installed version
  ([#132](https://github.com/wazootech/wiki/issues/132)).
- `wiki init --site-layout` CLI flag for setting a custom page layout file
  ([#138](https://github.com/wazootech/wiki/pull/138)).
- Wikipedia-themed build files for the docs wiki: `docs/build.py`,
  `docs/layouts/wikipedia.html`, `docs/assets/wikipedia.js`.
- **Library-first Python API**
  ([#112](https://github.com/wazootech/wiki/issues/112)) — `Wiki` session, typed
  `AuditReport` / `Issue` and operation result models, direct `Wiki.build`,
  `Wiki.init`, `Wiki.link`, `Wiki.render`, `Wiki.export`, and `Wiki.format`
  methods, curated `wiki.__all__`, and `py.typed`. See
  [Wiki Programmatic API](docs/wiki/Wiki_Programmatic_API.md).
- Typed **layout context** models (`LayoutContext`) validated at
  `build_layout_context` with expanded layout slot contract tests
  ([#106](https://github.com/wazootech/wiki/issues/106)).

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- Escape all raw HTML in wiki markdown rendering uniformly, including
  TOC/sidebar outline labels; strip SPARQL comment wrappers before site HTML
  rendering instead of passthrough
  ([#91](https://github.com/wazootech/wiki/issues/91), PR
  [#102](https://github.com/wazootech/wiki/pull/102))

### Changed

- Init/branding docs: Getting Started branding subsection; clarify tweak-comment
  workflow ([#107](https://github.com/wazootech/wiki/issues/107)).
- Page layouts use **`%wiki.*%` layout slots** instead of Jinja. Packaged
  layouts: `layouts/wikipedia.html` (Vector UI, copied on init), `index.html`
  (minimal full page when `site.layout` is unset). Bundled styles ship as linked
  `assets/wikipedia.css` (layout + metadata-format + Pygments merged); runtime
  `site.inline_css` removed.
- Document npm/npx install parity with `wiki` subcommands (README, Getting
  Started, Wiki CLI, wiki agent skill).
- Consolidate agent skills — `wiki-install`, `wiki-create`, `wiki-improve`, and
  `wiki-deploy` merge into single **`wiki`** skill under `skills/wiki/` with
  workflow references and `verify-cli.sh` / `audit.sh` scripts.
- Rename `link.style` values: `markdown` → `standard`, `obsidian` → `wikilink`
  (`wiki init --link-style`, validators, docs). Old values fail at load (no
  aliases).
- Rename release workflow to
  [`.github/workflows/release.yml`](.github/workflows/release.yml) (update npm
  and PyPI trusted publisher workflow filenames to match).
- Rename Pages deploy workflow to
  [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).
- `wiki init` removes `--force`, `--site-name`, and `--site-theme-color`. Init
  requires a clean directory; re-scaffold in a new directory or remove existing
  scaffold files manually. Branding uses `<!-- wiki tweak: … -->` comments in
  scaffolded `assets/logo.svg` and `layouts/wikipedia.html`.

### Migration

- **Library API:** If you imported audit dict helpers or relied on `run_check` /
  `run_lint` returning `dict[str, Any]`, switch to `AuditReport` and `Issue`
  (`report.ok`, `report.errors`, `issue.code`). Prefer
  `from wiki import Wiki, AuditReport` for new integrations.

- Remove `--force`, `--site-name`, and `--site-theme-color` from scripts and CI.
  To customize logo letter or theme after init, edit tweak comments in
  `assets/logo.svg` and `layouts/wikipedia.html` instead.

- Replace Jinja `{{ page.* }}` / `{{ site.* }}` in custom layouts with
  `%wiki.*%` slots (see
  [Layout slots](docs/wiki/Wiki_Configuration.md#layout-slots)). Remove
  `<style>{{ site.inline_css }}</style>`; link
  `%wiki.base_url%/assets/wikipedia.css` instead.

- Fresh `wiki init` writes **`wiki.yml`** (scaffold source:
  `src/wiki/templates/wiki.yml`), `layouts/wikipedia.html`,
  `assets/wikipedia.css`, and sets `site.layout: layouts/wikipedia.html` by
  default. Existing **`wiki.yaml`** configs still load; rename manually to
  `wiki.yml` or remove before re-init. `--site-layout minimal` omits
  `site.layout` (packaged `index.html` fallback).

- Projects that copied `layouts/shell.html` from an earlier unreleased build
  should replace it with `layouts/wikipedia.html` and update `site.layout`
  accordingly. Use monolithic page layouts with `%wiki.body%` for rendered page
  content.

- Rename `site.layout` and `wazoo:layout` paths from `*.html.j2` to `*.html` if
  you have not already.

- Reinstall the consolidated skill: `npx skills add wazootech/wiki@wiki -g -y`

- Remove stale copies from `~/.agents/skills/` or project `.agents/skills/`:
  `wiki-install`, `wiki-create`, `wiki-improve`, `wiki-deploy`

- Wiki doc pages merged into [Wiki Skill](docs/wiki/Wiki_Skill.md); per-skill
  pages removed

- In `link:` rename `style: markdown` → `style: standard` and `style: obsidian`
  → `style: wikilink`:

```yaml
# Before
link:
  style: markdown # or obsidian

# After
link:
  style: standard # or wikilink
```

## 0.1.15 — 2026-06-14

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- Release workflow keeps canonical `release.yaml` filename for npm OIDC trusted
  publishing; npm publish skips existing versions and verify step retries
  registry propagation.

## 0.1.14 — 2026-06-14

### Changed

- Consolidate [Wiki CLI templates](docs/wiki/wiki.md#ecosystem-templates)
  registry in Wiki_CLI: single shipped/planned table, SPARQL single-repo
  (`wiki-yasgui-template` absorbs Virtuoso scope), `wiki-{stack}-template`
  integration slugs, planned `wiki-astro-template`
  ([#96](https://github.com/wazootech/wiki/issues/96)). Slim README and
  downstream wiki pages to point at the canonical section; retire stale slugs
  (`sparql-service-template`, bare `nextjs-template`,
  `obsidian-quartz-template`, etc.).
- Remove `site.manifest` and `manifest.webmanifest`. Branding (site name, theme
  color, favicon, sidebar logo) lives in `site.layout` only; `wiki.yaml` `site:`
  keeps `layout`, `base_url`, and `url_style`. A brief 0.1.14 release added
  `--site-name` and `--site-theme-color` for logo SVG only; those init flags
  were removed before the next release — see Unreleased migration for the
  tweak-comment workflow.
- `wiki init` omits `lint:` keys that default to `off` (`headings`,
  `heading_levels`, `duplicate_headings`, `thematic_breaks`).
- Docs and agent skills use title-case H1 headings and sentence-case H2+ without
  numbered headings.

### Migration

- Delete the entire `site.manifest` block from `wiki.yaml`.
- Move branding into your `site.layout` file (for example
  `layouts/wikipedia.html`): edit sidebar label, `theme-color` meta tags, and
  asset URLs such as `%wiki.base_url%/assets/logo.svg`. Use `%wiki.*%` layout
  slots, not Jinja (see Unreleased migration).
- Replace legacy manifest placeholders and Jinja `{{ site.manifest.* }}` paths
  with literals or `%wiki.base_url%/assets/…` in custom layouts.
- Remove `<link rel="manifest">` and any dependency on built/served
  `manifest.webmanifest`.

## 0.1.13 — 2026-06-10

### Added

- `wiki-install` and `wiki-create` agent skills under `skills/` — install the
  CLI and scaffold a workspace with `wiki init` plus a light preferences wizard

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- setuptools package discovery includes `wiki.schemas`, `wiki.site`, and
  `wiki.mdit_py_plugins` subpackages
- Default page layout spacing and copy-button click dead band
- Compacted JSON-LD output prunes `@context` to prefixes used in the document

### Changed

- Release workflow uses Node 24 for npm OIDC trusted publishing

## 0.1.11 — 2026-06-09

### Added

- `site.manifest` — Web App Manifest-shaped block (`name`, `short_name`,
  `theme_color`, `background_color`, `start_url`, `display`, `icons`) drives
  layout chrome, `{{ site.manifest.json }}` / `{{ site.manifest.url }}`
  placeholders, and `manifest.webmanifest` on `wiki build` / `wiki serve`
- `graph.implicit_types` and `graph.implicit_types_policy` (`fallback` |
  `append`) — vault-wide default `rdf:type` CURIEs for documents missing `type`
  / `@type`, or merged with explicit types when policy is `append` (SHACL shape
  documents skip append)

## 0.2.3 — 2026-10-10

### Added

- Hidden SPARQL queries in inline render blocks — wrap the fenced query in an
  HTML comment (`<!-- sparql:start` … `-->`) so built pages show only the
  results table; visible-query syntax is unchanged
  ([#73](https://github.com/wazootech/wiki/issues/73))
- JSON Schema frontmatter validation in `wiki check` — bind schemas on SHACL
  shape documents with `wazoo:jsonSchema` + `sh:targetClass`, or append per-page
  schemas; configurable via `check.frontmatter_schema` and
  `check.missing_schema_ref`
  ([#71](https://github.com/wazootech/wiki/issues/71))
- Standalone `wiki` executables for Linux, macOS, and Windows via PyInstaller —
  published to GitHub Releases with `SHA256SUMS` on each `v*` tag
  ([#77](https://github.com/wazootech/wiki/issues/77))
- Unified [`.github/workflows/release.yml`](.github/workflows/release.yml):
  PyPI, npm, and GitHub Release binaries in one workflow (replaces separate
  release workflows)
- `wiki-deploy` agent skill — GitHub Pages setup aligned with
  [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml); pip and uv
  workflow templates, deploy anti-patterns, and Pages `build_type` verification

### Changed

- `wiki init` no longer scaffolds starter JSON Schema files — SHACL-only
  `Person_Shape.md` is the default; add `wazoo:jsonSchema` bindings when you
  want JSON Schema validation
- Agent skills — restore `wiki-improve/scripts/audit.sh` (was empty in rename
  commit); `wiki-install` capability probe (`wiki fmt --help`) catches stale
  PATH installs; `wiki-create` default-on post-init `check --strict` with
  opt-out; stale-CLI handling aligned across create/deploy/improve; eval updates
- `wiki-create` skill — init flag reference is `wiki init --help` (removed
  duplicated `init-options.md`); README preflight and post-init `.gitignore`
  guidance; infer `--repo` from git/attachment; batch optional prefs;
  wiki-deploy handoff at clean exit
- `wiki-install` skill — `python3 -m pip` and pipx troubleshooting fallbacks;
  IDE pip tool vs terminal install on macOS
- `wiki-deploy` skill — forbid `uv pip install` without venv on standalone
  repos; eval for CI “No virtual environment found” footgun; embed uv/pip
  workflow templates wholesale (no install hybridization)
- [Getting Started](docs/wiki/Getting_Started.md) and
  [Wiki Skills](https://github.com/wazootech/wiki/blob/4ef83f19ac80d394963cb02368cddb86464c629f/docs/wiki/Wiki_Skills.md) — refresh agent skills after Wiki CLI
  upgrades; avoid committing stale `.agents/skills/`
- `wiki upgrade` on standalone binaries prints GitHub Releases re-download
  instructions instead of calling pip
- `link.style` value `wikilink` renamed to `obsidian` (standard Markdown vs
  Obsidian wikilinks); `wiki init --link-style` and docs use the new names

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- `wiki init --graph-implicit-types-policy` accepts `fallback` or `append` (was
  incorrectly `override`) ([#72](https://github.com/wazootech/wiki/issues/72))

### Changed (breaking)

- Layout template context uses nested namespaces (`site.*`, `page.*`, `wiki.*`)
  instead of flat keys (`page_title`, `site_manifest_name`, …); update custom
  `.html.j2` layouts (see Migration)

- `wiki-best-practices` agent skill renamed to `wiki-improve` — reinstall with
  `npx skills add wazootech/wiki@wiki-improve -g -y`; improve-style advisor
  framing and prioritized findings report; `audit.sh` pipeline unchanged

- Remove `site.title` and `site.theme_color`; use `site.manifest.name` and
  `site.manifest.theme_color` instead

- Remove `graph.wiki_base`; auto-generated document IRIs default from
  `graph.context.wiki` with optional `graph.base_iri` override

- Rename init flag `--graph-wiki-base` → `--graph-context-wiki` (sets
  `graph.context.wiki` in the scaffold)

- Rename `graph.uri_ext` → `graph.include_file_extension`, `graph.default_types`
  → `graph.implicit_types`, and `graph.default_types_policy` →
  `graph.implicit_types_policy`

- **CLI flags** align with `wiki.yaml` block paths: `--wiki-inputs` (was
  `--vault-inputs`, was `--input-dir`), `--site-base-url` (was `--base-url`),
  `--site-url-style` (was `--url-style` / serve `--style`),
  `--graph-context-wiki` (was `--wiki-base` / `--graph-wiki-base`),
  `--graph-content-predicate` (was `--content-predicate`); `--link-style`
  unchanged. Remove `--wazoo` / `--graph-wazoo`; `graph.context.wazoo` stays
  fixed in the init scaffold like other built-in prefixes.

- Rename `wiki.input_dirs` → `wiki.inputs` and `wiki.asset_dirs` → `wiki.assets`
  (was `vault.xxx` before the top-level block rename)

- Load `wiki.yaml` / `wiki.json` through strict Pydantic schema validation
  (`extra='forbid'` on every block)

- **Unified Config:** remove the flat runtime `Config` and `WikiFileConfig` /
  `from_file_config()` bridge; the loaded model matches yaml blocks
  (`config.wiki.inputs`, `config.site.base_url`, etc.). Programmatic callers
  must use nested construction or `Config.for_root()`.

- Rename root loader type `WikiConfig` → `Config`
  (`from wiki.config import Config`); **`WikiConfig`** reserved for a future
  `wiki:` yaml section

- Rename exported section types: `VaultBlock` → `VaultConfig` → `WikiConfig`, …;
  add `FmtConfig` for `Config.fmt` (`.options` / `.toml`)

- Rename `DEFAULT_CHECK_RULES` / `DEFAULT_LINT_RULES` → `DEFAULT_CHECK_CONFIG` /
  `DEFAULT_LINT_CONFIG`

### Changed

- Page layouts render through Jinja2 (`.html.j2`) instead of `{placeholder}`
  string substitution; `wiki init` copies `layouts/default.html.j2` from the
  packaged template
- Packaged default CSS is `layout_default.css` (plain CSS, not a Jinja template)

### Changed (breaking)

- Rename `site.layout` and `wazoo:layout` targets from `*.html` to `*.html.j2`
- Replace `{key}` layout tokens with Jinja `{{ key }}`; CLI-injected HTML/JSON
  slots use safe markup (or explicit `| safe` for hand-authored template HTML)

### Changed

- Packaged init templates renamed to `layout_default.html.j2` and
  `layout_default.css`; default page CSS moved out of `site.py` into the
  template bundle
- Internal domain types (`PageRoute`, `BrokenLink`, `VirtualPage`,
  `InitOptions`, etc.) live under `wiki.schemas` as Pydantic models;
  `Config.check` and `Config.lint` are `CheckConfig` / `LintConfig` instances
  (not plain dicts)
- `Context` (RDF prefix bindings) lives in `wiki.context`; `Config.context` is a
  computed property from `graph.context`

### Migration

- Agent skill `wiki-best-practices` → `wiki-improve`:
  `npx skills add wazootech/wiki@wiki-improve -g -y` (remove stale
  `wiki-best-practices` from `~/.agents/skills/` or project `.agents/skills/` if
  present). Wiki doc page renamed to
  [Wiki Skill improve](docs/wiki/Wiki_Skill_improve.md).
- **Layout template variables (breaking):** flat keys removed; use nested paths
  in custom `.html.j2` files:

| Flat (remove)                   | Nested (use)                                   |
| ------------------------------- | ---------------------------------------------- |
| `site_base_url`                 | `site.base_url`                                |
| `site_url_style`                | `site.url_style`                               |
| `site_manifest_name`            | `site.manifest.name`                           |
| `site_manifest_theme_color`     | `site.manifest.theme_color`                    |
| `site_manifest_url`             | `site.manifest.url`                            |
| `manifest_json`                 | `site.manifest.json`                           |
| `logo_svg`                      | `site.logo_svg`                                |
| `inline_css`                    | `site.inline_css`                              |
| `page_title`                    | `page.title`                                   |
| `page_content`                  | `page.content`                                 |
| `page_kind`                     | `page.kind`                                    |
| `body_class`                    | `page.body_class`                              |
| `layout_class` / `layout_label` | `page.layout.class` / `page.layout.label`      |
| `type_label`                    | `page.type_label`                              |
| `infobox_html` / `toc_html` / … | `page.nav.infobox` / `page.nav.toc` / …        |
| `metadata_*_html`               | `page.metadata.tool` / `.tab` / `.pane`        |
| `source_markdown`               | `page.source`                                  |
| `all_pages_json`                | `wiki.pages_json`                              |
| `current_slug_json`             | `page.slug_json` (plus new `page.slug` string) |

See
[Wiki Configuration — Template variables](docs/wiki/Wiki_Configuration.md#template-variables).

1. In `wiki:` rename path keys:
   - `input_dirs` → `inputs`
   - `asset_dirs` → `assets`
1. In `graph:` rename keys:
   - `uri_ext` → `include_file_extension`
   - `default_types` → `implicit_types`
   - `default_types_policy` → `implicit_types_policy`
   - `wiki_base` → remove; set `context.wiki` instead (optional `base_iri` when
     document IRIs must differ from the `wiki:` namespace)
1. Programmatic imports: root loader is `Config` from `wiki.config` (was
   `WikiConfig`); section types from `wiki.schemas` (`WikiConfig` (was
   `VaultConfig`), `CheckConfig`, `FmtConfig`, etc.); `DEFAULT_CHECK_CONFIG` /
   `DEFAULT_LINT_CONFIG` from `wiki.config`; `Config.fmt` is `FmtConfig | None`
   with `.options` / `.toml`
1. In `site:` move branding into `manifest:`:
   - `title` → `manifest.name`
   - `theme_color` → `manifest.theme_color`
1. In `link:` rename `style: wikilink` → `style: obsidian` (default remains
   `markdown`)
1. Page layouts:
   - Rename `site.layout` and `wazoo:layout` paths from `*.html` to `*.html.j2`
   - Replace flat template keys with nested Jinja paths (`{{ page.title }}`,
     `{{ site.manifest.name }}`, …; see
     [Template variables](docs/wiki/Wiki_Configuration.md#template-variables))

## 0.1.9 — 2026-06-08

### Added

- `link.style` (`markdown` default, or `wikilink`) controls `wiki link --apply`
  output format
- `lint.link_style` convention audit flags wikilinks in body prose when
  `link.style` is `markdown`
- `site.title` drives layout chrome (`{site_title}`) and the logo glyph on
  build/serve

### Changed (breaking)

- **Nested config blocks only:** settings live under `vault:`, `graph:`,
  `site:`, and `link:`; unknown top-level keys fail at load (no
  `wiki config migrate`)
- Remove `check.forbidden_layout_keys`; `template` / `wiki:template` frontmatter
  are ordinary properties (layout selection uses `wazoo:layout` only)
- Move `check.broken_links` to `lint.broken_links` in `wiki.yaml` (unknown
  `check` keys fail at load)
- **`wiki build`** preflight runs `lint` then `check` (unless `--no-check`)
- Split audit lanes: **`wiki check`** = integrity (SHACL, routes, collisions,
  layout); **`wiki lint`** = conventions including `lint.broken_links`
- Move `filename_pattern` and `headings` severities from `check:` to `lint:` in
  `wiki.yaml` (old keys fail at load)

### Changed

- `lint.headings` applies sentence-case checks to H2+ only; H1 title case is
  conventional
- `lint.headings` flags Setext underlined headings; vaults should use ATX `#`
  headings only
- Heading auditor skips thematic `---` inside fenced code and ignores
  capitalized link text in headings

### Migration

1. Group former top-level keys under blocks (unknown top-level keys fail at
   load):
   - `input_dirs`, `asset_dirs`, `exclude`, `filename_pattern` → `vault:`
   - `wiki_base`, `content_predicate`, `context` / `@context`, `uri_ext` →
     `graph:`
   - `site_title`, `wiki_page_layout` / `page_layout`, `base_url`, `url_style` →
     `site:` (`title`, `layout`, `base_url`, `url_style`)
   - `link_renames`, `link_style` → `link:` (`renames`, `style`)
   - `serve_api` → `sparql_service`
1. Move `check.broken_links` to `lint.broken_links`
1. Move `check.filename_pattern` and `check.headings` to `lint:` if still
   present
1. Add `\.md` to your `vault.filename_pattern` regex
1. Run `wiki lint` then `wiki check` in CI

## 0.1.8 — 2026-06-05

### Changed

- Require `snake_case` config keys only for top-level `wiki.yaml` settings
- Require `snake_case` nested `check` rule keys: `filename_pattern`,
  `broken_links`, and `headings`
- Fail fast on invalid config files, unknown keys, removed aliases, and
  malformed nested config blocks

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- Surface config-load errors consistently through the CLI instead of silently
  falling back to defaults

## 0.1.7 — 2026-06-05

### Added

- `wiki fmt` subcommand for formatting wiki content
- Optional disk-backed graph cache support
- Configurable HTML template scaffolding for generated sites
- Heading and broken-link audits in `wiki check`
- Expanded docs and generated site content for CLI subcommands and wiki concepts

### Changed

- Simplified `wiki init` scaffolding and prompts
- Refined site generation and HTML template extraction

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- Markdown link and microdata CURIE scanning in link audits
- Flaky SPARQL query ordering in docs checks

## 0.1.5 — 2026-06-01

### Added

- `wiki view <file>` command for terminal document rendering with Rich
- Rich dependency for ASCII-safe terminal output
- YAML, YML, and JSON document support alongside Markdown
- CURIE expansion for HTML microdata attributes
- Typed HTML rendering with infoboxes and `wiki:template` support
- In-process RDF graph cache so multiple SPARQL operations in one run share a
  single graph build; `--reload` on `query`, `render`, and `build --render`
- `wiki serve --watch` rebuilds the in-memory graph and SPARQL blocks when vault
  files change

### Changed

- Replaced on-disk graph cache (`.wiki/cache/`) and incremental render-state
  with runtime-only caching

### Changed

- A frontmatter field whose value is `0`, `0.0`, `false` or `""` now produces a
  triple instead of being silently dropped from the graph. Only absence is
  dropped: `null`, an empty list and an empty mapping. A wiki that wrote
  `draft: false` or `price: 0` gains those triples, which can trip a closed
  shape or change `render` output, and `sh:minCount 1` on such a field now
  passes ([#374](https://github.com/wazootech/wiki/issues/374)).

### Fixed

- Linkify only known document slugs in SPARQL results
- Regenerate stale SPARQL blocks in docs

### Removed

- Loose blank node resolution keyed on name/givenName+familyName
  (`build_person_name_map`, `resolve_blank_nodes`)
- `--all`, `--rebuild-cache`, and `--no-cache` flags

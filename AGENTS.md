# Agent Guidelines

Welcome! This document outlines the style, hygiene, and design guidelines for managing and contributing to this wiki. These guidelines are enforced by the TypeScript Wiki CLI: `fmt` (mechanical Markdown), `check` (integrity), and `lint` (conventions). Canonical wiki-authoring detail lives in the wiki [Style Guide](docs/wiki/Style_Guide.md).

This repository dogfoods the docs wiki at `docs/wiki.yml` (`docs/wiki/`). Use **`-c docs/wiki.yml`** on wiki commands here so local runs match CI.

### Product naming

- **Wiki** — overall product name in prose (docs, CHANGELOG).
- **Wiki CLI** — specifically for the command-line interface (`wiki` command).
- **TypeScript API** — the in-process API exported from `src/wiki/mod.ts` and published as `@wazootech/wiki`. It runs on Node.js, Bun and Deno.
- **`wiki`** — the command and subcommands (`wiki fmt`, `wiki check`, …). Use for PATH checks, install verification, and shell examples.
- **`@wazootech/wiki`** — the npm package: the `wiki` command and the TypeScript API, in JavaScript for Node.js, Bun and Deno. Up to 0.7.3 it was `wazootech-wiki` on npm (command only) and `@wazoo/wiki` on JSR; neither gets new versions.
- **`wazootech-wiki`** — the PyPI package and the standalone binaries. The wheels embed the compiled binary (`scripts/build_binary.ts`), and add a thin subprocess API; see [Python binding](#python-binding).
- **Do not** write `wiki-cli` in user-facing text. Keep hyphenated forms only where they are literal identifiers (repo slugs, URL paths, test fixtures, `wiki:` CURIEs).

## Wiki rules

### Clean filenames

- **Rule:** Default user-facing examples should prefer **Wikipedia-style** filenames for ordinary pages (e.g., `Opal_Security.md`, `Gregory_Davidson.md`) — preserved capitalization and underscores. Do not default to lowercase kebab-case (`opal-security.md`). Reserve `index.md` only for folder index routes. Avoid spaces and other unsafe route characters.
- **Enforcer:** `lint.filename_pattern` in `wiki.yaml` (warning by default). Route safety (spaces, unsafe URL characters) always fails as an error in `wiki check`.

### Internal links

- **Rule:** Use standard Markdown links to other wiki pages (`Page_Name.md`). GFM relative links are also accepted. Do not use Obsidian-style `[[slug]]` wikilinks in this wiki. Ensure internal links point at existing documents.
- **Enforcer:** `lint.broken_links` (warning by default) — wikilinks, markdown page links, heading fragments, assets, and `wiki:` CURIEs in frontmatter and microdata. `lint.link_style` (warning by default) flags wikilinks in body prose when `link.style` is `standard`. Repair with `wiki link --fix-broken`; suggest missing links with `wiki link` / `wiki link --apply` (separate from check/lint — see [Design Philosophies](docs/wiki/Design_Philosophies.md)).

### Style guidelines

- **Rule:** Use ATX `#` headings only (no Setext underlines); wiki tooling does not index underlined headings for title, TOC, or fragment links.
- **Rule:** Use title-case H1 headings. The H1 is the page title and the graph derives `schema:headline` from it, so do not repeat it as `headline` frontmatter; set `headline` only when it should differ. Use sentence-case H2+ headings (capitalize only the first word and proper nouns). Avoid numbered headings; keep headings concise and clear.
- **Rule:** Avoid using horizontal rules (`---`) for thematic breaks within page bodies.
- **Enforcer:** `wiki fmt` converts Setext underlines to ATX `#` headings. `lint.headings` (off by default; set to `warning` or `error` in `wiki.yaml`) flags sentence-case H2+ and numbered headings — not ATX syntax.

### Markdown flavor

Use Markdown links for all internal and external URLs.

### Formatting (`wiki fmt`)

- **Rule:** After editing any wiki page under `docs/wiki/` (including reference docs such as [Wiki Configuration](docs/wiki/Wiki_Configuration.md)), run `wiki fmt` on the changed files before commit. Do not hand-align Markdown tables or list spacing — the Deno formatter owns mechanical layout; CI fails on drift.
- **Enforcer:** `wiki fmt --check` in CI (same order as [wiki lint](docs/wiki/wiki_lint.md): fmt → lint → check).

## Developer notes

### Scope boundaries

Wiki CLI aims to be a one-stop semantic Markdown wiki toolchain, similar in spirit to Go/Deno-style batteries-included tooling for its domain. Keep core scope focused on trust (`check`, `lint`, `fmt`), intelligence (`query`, `render`, `export`), and publish/preview (`build`, `serve`) workflows: graph construction, SHACL and JSON Schema validation, RDF/JSON-LD export, SPARQL query/render workflows, static HTML build, local preview, and CI-friendly checks.

Before adding a subcommand, ask whether it strengthens the semantic Markdown wiki toolchain. If it belongs to validation, graph construction, RDF/JSON-LD/SPARQL interoperability, static publishing, local preview, or CI-friendly checks, it may belong in Wiki CLI. If it is generic authoring, Obsidian app control, vault search, daily notes, task/tag dashboards, sync, history, PDF/print conversion, or generic file/process automation, use or document existing primitives instead.

Guarded semantic writes are in scope (#353): operations whose meaning depends on the wiki's semantics — creating a page of a known type, setting a typed frontmatter field, patching a heading section, moving or deleting a page with its inbound links — validated against shapes, routes, and the link graph before anything is written. They share one core (`Wiki.edit()`, #355) that the CLI verbs, `wiki mcp` (#356), and any later adapter wrap. Blind file writes, app-control verbs, and Git commits stay out: the CLI never commits.

Do not add Wiki CLI features that duplicate existing primitives unless there is a clear semantic-wiki reason:

- Use Obsidian CLI or Obsidian plugins for app/vault authoring workflows: daily notes, append/read current note, templates, task lists, tags, tag dashboards, vault search, plugin reload, DevTools, screenshots, DOM/CSS inspection, and sync.
- Use shell tools for generic file operations, printing, process composition, text filtering, and one-off automation.
- Use Git for history, diff, branching, sync, and collaboration workflows.
- Use Pandoc or dedicated document tools for PDF/print/export formats outside Wiki CLI's semantic RDF/static HTML outputs.
- Use static-site templates or downstream apps for custom publish surfaces; Wiki CLI owns the artifact contract, not every frontend.

Compatibility is allowed at the edges. Wiki CLI may parse, validate, preserve, and render Obsidian-authored Markdown, including wikilinks, but should not become an Obsidian automation layer. Prefer standard Markdown links in this docs wiki.

### TypeScript bindings

The npm package `@wazootech/wiki` ships the `wiki` executable and the in-process API: `.` (`src/wiki/mod.ts`), `./theme` (`src/wiki/theme.ts`) and `./cli` (`src/wiki/cli.ts`). Do not add a `Wiki` wrapper class that runs the command: it can only return an exit code plus captured text, which is strictly weaker than the typed in-process results. Do not introduce a Python subprocess or require users to install a second runtime.

`bun run build` (`tsdown.config.ts`) writes `dist/`. It bundles the `@std` packages, which npm users can't install from JSR, and the embedded formatter plugins; `THIRD_PARTY_NOTICES.md` lists both. Packages in `dependencies` stay external. `bin/wiki.js` calls `main`. `bun run check:package` installs the packed package in an empty project, compares its exports with `scripts/package-exports.json`, and runs the library and the command on Node.js, Bun and Deno. CI does this on Linux and Windows, and also runs `scripts/smoke_cli.sh` on Node.js 22 and the `.node-version` release, on Bun, and on Alpine.

Python is served by the binding below. Other languages that cannot embed JavaScript would be served by generated clients over the command, derived from the JSON Schema it already emits; that codegen is not built yet, so do not assume such a package exists.

### Python binding

`wazootech-wiki` on PyPI (from 0.2.0) ships the Wiki CLI as a native binary, the way ruff and uv do, not an engine port. `scripts/build_wheel.py` wraps each compiled standalone binary in a `py3-none-<platform>` wheel, under `.data/scripts/`, so pip installs it as `wiki` with no Python in the hot path; it refuses a binary whose architecture or platform floor (glibc symbol versions, macOS `LC_BUILD_VERSION`) does not match the tag. Its `TARGETS` must match the `build-standalone` matrix in `release.yml`. `python/wiki/` is the typed API that finds and runs that binary, plus a `py3-none-any` fallback wheel (`--pure`) whose `wiki` console script runs a standalone `wazootech-wiki` from `PATH`, never `wiki` itself. The launcher forwards signals to the binary and returns its exit code. `wiki upgrade` recognizes a pip-installed binary through the dist-info `RECORD` (`isPypiInstall` in `src/wiki/upgrade.ts`) and defers to pip, as it does to npm. CPython cannot embed Deno, so the Python API is subprocess-only; do not port engine logic to Python. `python/tests/` runs only against an installed wheel (build it with `scripts/build_wheel.py`, install it into a clean venv, then `python -m unittest discover -s python/tests`), because the failures it guards against (#316) cannot be seen from the source tree.

### Running validations

Before submitting commits, format the wiki and verify against the active schema and guidelines. In this repo, mirror CI:

```bash
bun install
bun run ci   # fmt:check, lint, check, test
bun run build && bun run check:package

bun src/wiki/cli.ts -c docs/wiki.yml fmt --check
bun src/wiki/cli.ts -c docs/wiki.yml lint --strict
bun src/wiki/cli.ts -c docs/wiki.yml check --strict
bun src/wiki/cli.ts -c docs/wiki.yml render --check
bun docs/build.ts --output-dir _site
```

`wiki link` is **report-only by default** — it lists missing wikilink opportunities but does not write files or fail the build. `wiki link --fix-broken` supports link hygiene for publishable wikis. `wiki link --apply` is optional wiki-gardening: useful when desired, but not required for validation, publishing, or Obsidian compatibility. CI gates link hygiene only if `wiki link --check` is wired in.

The `Wiki` class is the in-process library surface. Unit tests under `tests/` run on Bun.

### Deploy configuration

- Platform: Cloudflare Workers static assets (`wrangler.jsonc`), deployed by Workers Builds from `main`
- Production URL: https://wiki.wazoo.dev
- Previews: Workers Builds serves each branch at `<branch>.preview.wiki.wazoo.dev`
- Verification: after landing docs/site changes, wait for the **Workers Builds: wiki** check on the merge commit and verify the production URL loads.
- https://schema.wazoo.dev is a second Worker, `wazoo-schema` (`schema/wrangler.jsonc`), which `bun scripts/build_schema.ts` builds from `schema/`: an index page, and a page for each term at its IRI. `wazoo.ttl` defines the `wazoo:` terms that all Wazoo projects share; a new one must be defined there first, and `tests/schema_site_test.ts` checks this. Add a term only if no well-known vocabulary has it: look in schema.org, then Dublin Core, PROV, PAV and iCalendar. Classes are PascalCase and properties are camelCase. Put each term in a group in `site.json`, say what values a property has, show the term in a file in `schema/examples/` with made-up data, and raise `owl:versionInfo`. `replaced.ttl` lists every older term with its replacement; never remove one, because stored data still uses them. Write general definitions, with no data, names or links from a private project. `bun scripts/schema_scan.ts <checkout>...` finds namespaces that the page does not list; don't run it in CI.

### Release workflow

To release, change the version in a pull request and merge it. Nothing else is needed: no tag, no GitHub Release and no sign-in. **Merging a new version publishes it everywhere**, so the pull request must say so. A merge that keeps the version publishes nothing.

The version is in `package.json`, `pyproject.toml`, `src/wiki/version.ts`, and `docs/wiki/wiki.md`. `tests/version_test.ts` checks their agreement. Three more places pin the version and are not generated: the `example shape` JSON in `docs/wiki/wiki_mcp.md`, and the version and manifest-fingerprint assertions in `tests/mcp_test.ts` and `tests/graph_cache_test.ts` (the manifest includes `VERSION`, so the fingerprint hash changes on every bump). Update `CHANGELOG.md`, regenerate docs SPARQL blocks with `bun src/wiki/cli.ts -c docs/wiki.yml render`, then format and validate the docs wiki. Only stable versions are released from `main`; a prerelease such as `0.8.0-rc.0` makes the workflow fail.

On every push to `main`, `.github/workflows/publish.yml` asks npm whether it has the version. If not, it releases that commit, in this order:

1. It runs `bun run ci`, builds and packs the npm package, and checks that file on Node.js, Bun and Deno.
2. It tags the commit `v<VERSION>`.
3. It starts `.github/workflows/release.yml` on the tag and waits for it. That compiles the standalone binaries with Bun for all six targets, then publishes the GitHub Release and, through Trusted Publishing, `wazootech-wiki` to PyPI.
4. It publishes `@wazootech/wiki` to npm, then installs it from there and uses it.

npm is last, so `wiki upgrade`, which asks npm, never names a version that isn't out everywhere.

- **If something fails,** fix the cause and use **Re-run failed jobs** on that `Publish` run. Each step skips what is already published. Until that release is finished, later pushes to `main` fail this workflow and name the commit. If the commit itself is bad, release a new version.
- **Don't push `v*` tags, create releases or publish packages by hand.** A tag pushed by hand starts nothing, and a version whose tag is on another commit is refused.
- **Don't rename these two files or move a publish between them.** npm accepts only `publish.yml`. PyPI accepts only `release.yml` with the `pypi` environment, which accepts only `v*` tags; that is why `release.yml` runs on the tag.

The PyPI wheels are built from the published release assets after `SHA256SUMS` verifies them, so a wheel never ships before, or differently from, its release binary. The platform wheels upload before the binary-less fallback, so an index caught mid-upload never lists the fallback alone (#347). The PyPI job is skipped unless the repository variable `PYPI_PUBLISH_ENABLED` is `true`.

### Config schema changes

When changing `wiki.yaml` schema or rejecting invalid keys:

- **Fail fast** with allowlist validation (`unknown top-level keys`, `Invalid wiki keys`, etc.).
- **Do not** add per-key rename hints in error messages (e.g. "`input_dirs` → use `wiki.input_dirs`"). These tables are bloat, drift from the schema, and often suggest wrong mappings.
- **Do not** add `wiki config migrate`, batched alias tables, or other backwards-compat loaders unless the user explicitly requests migration support.
- **Do** document breaking moves in `CHANGELOG.md` (Migration section) and [Wiki Configuration](docs/wiki/Wiki_Configuration.md).

Upgrade narrative belongs in docs and release notes, not in runtime error strings. **After editing `Wiki_Configuration.md`, run `wiki -c docs/wiki.yml fmt` on that file** (tables and long sections drift easily).

### Downstream templates

Starter templates live in the separate [wazootech/wiki-templates](https://github.com/wazootech/wiki-templates) repo and consume this repo's artifact contract: the `wiki` command, the `@wazootech/wiki` API, and `@wazootech/wiki/theme`. This repo's CI never builds them, so a change that reaches them is unverified until the templates are updated and built.

When a change alters that contract — the config schema, CLI subcommands or flags, the exported API surface, the layout token set, or the build/export output layout:

- **Update the affected templates in the same effort.** A major change is not done while a template it breaks is left stale; open the `wiki-templates` change alongside this one.
- **Refresh the template registry here** when templates are added, removed, or renamed: [README.md](README.md) and [Wiki CLI templates](docs/wiki/wiki.md#ecosystem-templates).
- **Bump pinned versions only after publishing.** Templates pin `wazootech-wiki==<VERSION>` (PyPI) and `npm:@wazootech/wiki@<VERSION>`; a merged change is invisible downstream until then, and a downstream typecheck against a stale published version is not evidence the template is fine.
- **Treat layout tokens as the sharpest edge.** `renderLayout` fills a fixed token map (`src/wiki/site/layout.ts`); a template that ships its own layout substitutes the rest itself, so adding, renaming, or dropping a token changes those templates.

### Architecture

See [CONTEXT.md](CONTEXT.md) for domain language and [Wiki Configuration](docs/wiki/Wiki_Configuration.md) for config semantics (`check` vs `lint` vs `fmt`).

## Code health

Family-wide rules live in the [wazootech workspace constitution](https://github.com/wazootech/workspace/blob/main/AGENTS.md#code-health-standards); this repo's specifics:

- **Before pushing**, run what CI runs: `bun run ci`.
- After writing tests, run `bun run mutation --mutate src/wiki/fnmatch.ts` on the source files they cover, one by one or with commas. Add `:10-40` to a path to check only those lines. Stryker changes the code in small ways and lists each change that no test noticed ("Survived"). Read that list: each one is a gap in the tests, or a change that makes no difference. Don't write a test just to raise the score, and don't run it in CI. It refuses the files that delete folders (such as `sources.ts`), because a changed copy could delete the wrong one on your machine.
- No `any` and no lint-ignore comments; narrow `unknown` or cast instead.
- Call the host through `src/wiki/sys.ts` (`node:` APIs); the engine runs on
  Node.js, Bun and Deno, so don't use `Deno.*` or `Bun.*` in `src/`
  (wazootech/workspace#50).
- A package the engine imports belongs in `dependencies`. The build fails if
  `dist/` imports one that isn't there, or bundles one that `tsdown.config.ts`
  doesn't list.
- The formatter plugins are embedded in `src/wiki/dprint/plugins.gen.ts`. After
  changing a plugin version, run `bun scripts/embed_dprint.ts`.
- CI runs Bun `1.x` (floating on purpose) and Node from `.node-version`.
- Third-party actions are pinned to full commit SHAs with a version comment; installs use `bun install --frozen-lockfile`.
- `secret-scan.yml` (gitleaks) runs on every PR and push to main; never suppress a finding.
- `code-health.yml` is warn-only (file length, TODO/FIXME without an issue link). `.github/CODEOWNERS` assigns review.

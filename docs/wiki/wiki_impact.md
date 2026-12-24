---
type: TechArticle
description: List the pages that depend on a page, directly or through other pages.
---

# `wiki impact`

Run `wiki impact` before editing a page to see which other pages might need updates. Pass a path relative to the config root or a page route.

## Usage

```sh
wiki impact wiki/Alice.md
wiki impact Alice --depth 1
wiki impact Alice --json
```

If `Team.md` links to Alice and `Handbook.md` links to Team, the first command prints:

```text
1	wiki/Team.md
2	wiki/Handbook.md
```

The first column shows the shortest distance to Alice. The second shows the page path. Each page appears once, even if links form a cycle. The starting page never appears.

Use `--depth 1` for direct references. Any positive integer limits the number of steps. Omit the flag to follow all dependencies. Use `--json` for the starting path and a `pages` array with `depth`, `route`, and `path` for each result.

## Which references count

The command follows Markdown links, wikilinks and RDF references. It also checks nested metadata for `wiki:` references, even on pages without a `type`. Both `wiki:Alice#section` and `wiki:Alice.md` point to Alice.

A Turtle block counts as a reference from the page that contains it. For direct links in both directions, use [wiki file refs](wiki_file_refs.md).

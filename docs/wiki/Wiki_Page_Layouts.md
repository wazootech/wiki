---
type: TechArticle

description: Wiki page layout files for build and serve output.
---

# Wiki Page Layouts

Wiki CLI builds each article into HTML using a **page layout** file. Two levels apply:

1. **Site default** — `site.layout` in [Wiki Configuration](Wiki_Configuration.md) (for example `index.html`)

1. **Per-page override** — optional `wazoo:layout` frontmatter on a single markdown file (`.html` only)

## `site.layout`

Set the path in `wiki.yml` (or `wiki.yaml`) relative to the directory that contains the config file:

```yaml
site:
  layout: index.html
```

By default, if `site.layout` is omitted, Wiki CLI uses the built-in minimal fallback `index.html` layout. Set `site.layout` to your custom layout path to configure a customized page shell.

## `wazoo:layout`

Override the site default for one page:

```yaml
type: schema:Person

wazoo:layout: layouts/article.html

givenName: Ethan

familyName: Davidson
```

When `wazoo:layout` is omitted, the page uses `site.layout`. Layout files must exist and end in `.html`. `wiki check` reports missing `wazoo:layout` paths as errors.

`wazoo:layout` is ordinary frontmatter: it appears in the RDF graph like other properties.

## Layout slots

Layout files use `%wiki.*%` slot substitution (not Jinja). The **canonical reference** is [Layout slots](Wiki_Configuration.md#layout-slots) in Wiki Configuration.

The CLI fills the three built-in slots. A theme built on `@wazootech/wiki/theme` can pass a map of its own slots to `renderLayout`/`renderPageLayout`; see [Custom layout tokens](Deno_API_Reference.md#custom-layout-tokens).

Custom logos and favicons are layout markup plus `wiki.assets` overrides; see [Custom logos and icons](Wiki_Configuration.md#custom-logos-and-icons) in Wiki_Configuration.

## Related

- [wiki build](wiki_build.md)

- [wiki serve](wiki_serve.md)

- [Style Guide](Style_Guide.md)

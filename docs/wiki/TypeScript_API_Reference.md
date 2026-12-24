---
type: TechArticle
description: How TypeScript callers use the Wiki engine as a library.
---

# TypeScript API Reference

TypeScript callers **embed the library**. There is no wrapper to install and no subprocess to spawn. Install `@wazootech/wiki` from npm in a Node.js, Bun or Deno project:

```ts
import { Wiki } from "@wazootech/wiki";

const wiki = Wiki.load("docs/wiki.yml");
const report = await wiki.check(null, { strict: true });
```

Every operation is a typed method on the library's `Wiki` class: `check`, `lint`, `format`, `fix`, `render`, `build`, `export`, `link`, `edit`, `show`, `refs`, `query`, `graph`, `dataset`, `graphs`, `serve`, `install`, `update`, and `remove`, plus the static `Wiki.init` and `Wiki.load`. `impact`, `mcp`, and `upgrade` are CLI commands, not methods. Report-producing calls return structured results rather than captured text.

## Library or command

The npm package has both the library and the `wiki` command. Use the library from TypeScript and JavaScript: it returns typed results, where running the command gives you an exit code and text. Use the command in shells, CI, and languages that cannot embed JavaScript; generating typed clients for those languages from the JSON Schema the command already emits is planned work.

Up to 0.7.3, the library was only on JSR, as `@wazoo/wiki`, and the npm package `wazootech-wiki` had only the command. To move, install `@wazootech/wiki` and change the imports; the exports are the same.

## Custom themes

Embedding `@wazootech/wiki` is the path for programmatic use of the engine. For a published site with a frontend other than the built-in `wiki build` output, embed the theme entrypoint `@wazootech/wiki/theme`, which exports the static-site build surface (`buildSite`, `buildStaticSite`, `buildThemedSite`, the Markdown and layout renderers, and the asset and path helpers). See the [Deno API Reference](Deno_API_Reference.md).

## Related

- [Wiki Programmatic API](Wiki_Programmatic_API.md) — usage guide and design rationale
- [Deno API Reference](Deno_API_Reference.md) — full engine surface
- [Wiki CLI](wiki.md) — command reference

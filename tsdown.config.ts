import { defineConfig } from "tsdown";
import manifest from "./package.json" with { type: "json" };

// The `@std` packages are bundled, because npm users can't install them from
// JSR: update THIRD_PARTY_NOTICES.md together with `onlyBundle`. Everything else
// stays external, our own packages above all, because an app must load one copy
// of `sparql-engine`. The build fails if another package gets bundled, or if the
// output imports one that isn't in `dependencies`.
export default defineConfig({
  entry: {
    index: "src/wiki/mod.ts",
    cli: "src/wiki/cli.ts",
    theme: "src/wiki/theme.ts",
  },
  format: "esm",
  platform: "node",
  target: "es2022",
  dts: true,
  outExtensions: () => ({ js: ".js", dts: ".d.ts" }),
  deps: {
    onlyBundle: [
      "@std/path",
      "@std/toml",
      "@std/yaml",
      "@jsr/std__collections",
      "@jsr/std__internal",
    ],
    onlyImport: Object.keys(manifest.dependencies),
  },
});

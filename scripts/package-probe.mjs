// Uses the installed package as a library on the wiki in ./vault: it validates
// and queries the pages and builds the site, then checks that a broken page is
// caught. It fails if a result is wrong, and prints what it saw as one line of
// JSON. check-package.ts runs this same file on Node.js, Bun and Deno and
// compares the lines, so it uses only syntax and globals that all three have.
//
// Usage: <runtime> package-probe.mjs <package specifier>
import { deepStrictEqual, match } from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import process from "node:process";

const name = process.argv[2];
const api = await import(name);
const cli = await import(`${name}/cli`);
const theme = await import(`${name}/theme`);

const ok = await api.Wiki.load("vault/wiki.yml").check(null, {
  strict: true,
});
deepStrictEqual([ok.ok, ok.errors], [true, []]);

// Only vault/wiki/classes.ttl says that a person is a thing, so this needs the
// reasoner as well as the query engine.
const query =
  "PREFIX schema: <https://schema.org/> SELECT ?n WHERE { ?p a schema:Thing ; schema:name ?n }";
const found = await api.Wiki.load("vault/wiki.yml").query(query, {
  format: "json",
});
deepStrictEqual(JSON.parse(found).results.bindings, [
  { n: { type: "literal", value: "Ada" } },
]);

const site = await theme.buildStaticSite(api.Wiki.load("vault/wiki.yml"), {
  output_dir: "vault/_site",
});
deepStrictEqual([site.ok, site.page_count], [true, 2]);
match(readFileSync("vault/_site/wiki/Ada/index.html", "utf8"), /<p>A person/);
rmSync("vault/_site", { recursive: true });

const page = readFileSync("vault/wiki/Ada.md", "utf8");
writeFileSync("vault/wiki/Ada.md", page.replace("schema:name: Ada\n", ""));
const broken = await api.Wiki.load("vault/wiki.yml").check();
writeFileSync("vault/wiki/Ada.md", page);
deepStrictEqual([broken.ok, broken.errors.length], [false, 1]);
const [{ message }] = broken.errors;

const exports = [api, cli, theme].map((module) => Object.keys(module).sort());
console.log(JSON.stringify({ found, message, exports }));

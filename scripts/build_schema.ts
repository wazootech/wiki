/**
 * Builds https://schema.wazoo.dev/ from the files in `schema/`: one page, with
 * the terms of `wazoo.ttl` and what replaces the older terms in `replaced.ttl`.
 * `site.json` says how the page arranges them.
 *
 *     bun scripts/build_schema.ts    # writes schema/_site/
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fromFileUrl, join } from "@std/path";
import { Parser } from "n3";
import { pageHtml, replacedId, type SiteInfo } from "./schema_page.ts";
import { headers, redirects } from "./schema_routes.ts";
import {
  NAMESPACE,
  readReplaced,
  readVocabulary,
  toJsonLd,
} from "./schema_vocabulary.ts";

const SOURCE = fromFileUrl(new URL("../schema/", import.meta.url));
const OUTPUT = join(SOURCE, "_site");

/** The files of the site, by path. */
export type SchemaSite = Readonly<Record<string, string>>;

/** What the site is made from. */
export interface SchemaSource {
  readonly wazoo: string;
  readonly replaced: string;
  readonly info: SiteInfo;
  readonly template: string;
}

/** Every file of the site. */
export function renderSchemaSite(source: SchemaSource): SchemaSite {
  const { info, template } = source;
  const vocabulary = readVocabulary(source.wazoo);
  const replaced = readReplaced(source.replaced);
  const unknown = replaced.find(({ project }) => !(project in info.projects));
  if (unknown !== undefined) throw new Error(`Whose is ${unknown.iri}?`);

  const jsonLd = toJsonLd(new Parser().parse(source.wazoo));
  const files = {
    "wazoo.ttl": source.wazoo,
    "wazoo.jsonld": jsonLd,
    "replaced.ttl": source.replaced,
    "replaced.jsonld": toJsonLd(new Parser().parse(source.replaced)),
  };
  const old = replaced.filter(({ iri }) => iri.startsWith(NAMESPACE));
  return {
    ...files,
    "index.html": pageHtml(template, { vocabulary, replaced, info, jsonLd }),
    _headers: headers(Object.keys(files)),
    _redirects: redirects({
      terms: vocabulary.terms.map(({ name }) => name),
      replaced: Object.fromEntries(
        old.map((term) => [term.name, replacedId(term)]),
      ),
      projects: Object.keys(info.projects).filter(Boolean),
    }),
  };
}

/** The site made from the files in `schema/`. */
export function schemaSite(): SchemaSite {
  const read = (name: string) =>
    readFileSync(join(SOURCE, name), "utf8").replaceAll("\r\n", "\n");
  return renderSchemaSite({
    wazoo: read("wazoo.ttl"),
    replaced: read("replaced.ttl"),
    info: JSON.parse(read("site.json")) as SiteInfo,
    template: read("page.html"),
  });
}

if (import.meta.main) {
  rmSync(OUTPUT, { recursive: true, force: true });
  mkdirSync(OUTPUT, { recursive: true });
  for (const [path, content] of Object.entries(schemaSite())) {
    writeFileSync(join(OUTPUT, path), content);
  }
  console.log(`wrote ${OUTPUT}`);
}

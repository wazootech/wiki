/**
 * Builds https://schema.wazoo.dev/ from the files in `schema/`: an index
 * page, with the terms of `wazoo.ttl` and what replaces the older terms in
 * `replaced.ttl`, and a page for each term at its IRI. `site.json` says how the
 * index page arranges them.
 *
 *     bun scripts/build_schema.ts    # writes schema/_site/
 */
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { fromFileUrl, join } from "@std/path";
import { Parser } from "n3";
import { toJsonLd } from "./schema_jsonld.ts";
import { pageHtml, type SiteInfo } from "./schema_page.ts";
import { headers, redirects } from "./schema_routes.ts";
import { replacedId } from "./schema_term_html.ts";
import { termPageHtml } from "./schema_term_page.ts";
import {
  NAMESPACE,
  readReplaced,
  readVocabulary,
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
  /** The index page. */
  readonly template: string;
  /** The page of one term. */
  readonly termTemplate: string;
  readonly style: string;
  /** The files in `schema/examples/`, by name. */
  readonly examples: Readonly<Record<string, string>>;
}

/** The example named after a term, or else the first one that uses it. */
function exampleOf(name: string, examples: SchemaSource["examples"]): string {
  const uses = new RegExp(`\\bwazoo:${name}\\b`);
  const found = Object.entries(examples).filter(([, text]) => uses.test(text));
  const own = found.find(([file]) => file.startsWith(`${name}.`));
  const example = own ?? found[0];
  if (example === undefined) throw new Error(`No example of wazoo:${name}`);
  return example[1];
}

/** Every file of the site. */
export function renderSchemaSite(source: SchemaSource): SchemaSite {
  const { info, template, termTemplate } = source;
  const vocabulary = readVocabulary(source.wazoo);
  const replaced = readReplaced(source.replaced);
  const unknown = replaced.find(({ project }) => !(project in info.projects));
  if (unknown !== undefined) throw new Error(`Whose is ${unknown.iri}?`);

  const quads = new Parser().parse(source.wazoo);
  const jsonLd = toJsonLd(quads);
  const files = {
    "wazoo.ttl": source.wazoo,
    "wazoo.jsonld": jsonLd,
    "replaced.ttl": source.replaced,
    "replaced.jsonld": toJsonLd(new Parser().parse(source.replaced)),
  };
  const old = replaced.filter(({ iri }) => iri.startsWith(NAMESPACE));
  const termPages = vocabulary.terms.map((term) => {
    const about = quads.filter(({ subject }) => subject.value === term.iri);
    const page = termPageHtml(termTemplate, {
      term,
      vocabulary,
      terms: vocabulary.terms,
      classes: info.classes,
      standard: info.standard,
      example: exampleOf(term.name, source.examples),
      replaced: replaced.filter(({ replacedBy }) => replacedBy === term.iri),
      jsonLd: toJsonLd(about),
    });
    return [`${term.name}.html`, page] as const;
  });
  return {
    ...files,
    ...Object.fromEntries(termPages),
    "style.css": source.style,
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
    termTemplate: read("term.html"),
    style: read("style.css"),
    examples: Object.fromEntries(
      readdirSync(join(SOURCE, "examples"))
        .sort()
        .map((file) => [file, read(`examples/${file}`)]),
    ),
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

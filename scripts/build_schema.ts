/**
 * Builds https://schema.wazoo.dev/ from the files in `schema/`.
 *
 * `index.json` lists the vocabularies, and the root page is made from it. Each
 * Turtle file is one project's vocabulary, with its page at `/<project>`.
 * `wazoo.ttl` has the wiki terms, `https://schema.wazoo.dev/<term>`: their page
 * is `/wiki`, and each term's IRI redirects there.
 *
 *     bun scripts/build_schema.ts    # writes schema/_site/
 */
import { escapeHtml } from "../src/wiki/theme.ts";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { fromFileUrl, join } from "@std/path";
import { Parser } from "n3";
import {
  externalListing,
  indexEntries,
  indexTurtle,
  ownListing,
} from "./schema_index.ts";
import type { SchemaIndex } from "./schema_types.ts";
import { checkPaths, rdfHeaders, redirects, WIKI } from "./schema_routes.ts";
import { pageHtml, vocabularyIntro, vocabularyTerms } from "./schema_page.ts";
import { NAMESPACE, readVocabulary, toJsonLd } from "./schema_vocabulary.ts";

const SOURCE = fromFileUrl(new URL("../schema/", import.meta.url));
const OUTPUT = join(SOURCE, "_site");

/** The files of the site, by path. */
export type SchemaSite = Readonly<Record<string, string>>;

/** Every file of the site, from the Turtle files by name. */
export function renderSchemaSite(
  index: SchemaIndex,
  sources: Readonly<Record<string, string>>,
  template: string,
): SchemaSite {
  const site: Record<string, string> = {};
  let headers = "/*\n  Access-Control-Allow-Origin: *\n";
  const unlisted = Object.keys(sources).filter(
    (name) => !(name in index.vocabularies),
  );
  if (unlisted.length > 0) throw new Error(`Not in index.json: ${unlisted}`);

  const listings = Object.entries(index.vocabularies).map(([file, entry]) => {
    if (entry.external) return externalListing(entry.external, entry.status);
    const page = entry.page ?? file;
    const vocabulary = readVocabulary(
      file === WIKI ? NAMESPACE : NAMESPACE + file,
      sources[file] ?? "",
    );
    const { title, description, turtle, jsonLd } = vocabulary;
    site[`${page}.html`] = pageHtml(template, {
      title,
      description,
      file,
      jsonLd,
      url: NAMESPACE + page,
      source: `${file}.ttl`,
      intro: vocabularyIntro(vocabulary, entry),
      body: vocabularyTerms(vocabulary, entry),
    });
    site[`${file}.ttl`] = turtle;
    site[`${file}.jsonld`] = jsonLd;
    headers += rdfHeaders(`/${page}`, file);
    return ownListing(vocabulary, file, entry);
  });

  const terms = readVocabulary(NAMESPACE, sources[WIKI] ?? "").terms;
  const names = terms.map(({ name }) => name);
  checkPaths(
    names,
    Object.keys(sources).filter((name) => name !== WIKI),
  );
  const turtle = indexTurtle(index, listings);
  const jsonLd = toJsonLd(new Parser().parse(turtle));
  site["index.html"] = pageHtml(template, {
    title: index.title,
    description: index.description,
    url: NAMESPACE,
    file: "index",
    source: "index.json",
    jsonLd,
    intro: `    <p>${escapeHtml(index.description)}</p>`,
    body: indexEntries(listings, names),
  });
  site["index.ttl"] = turtle;
  site["index.jsonld"] = jsonLd;
  site._headers = headers + rdfHeaders("/", "index");
  site._redirects = redirects(names);
  return site;
}

/** The site made from the files in `schema/`. */
export function schemaSite(): SchemaSite {
  const read = (name: string) =>
    readFileSync(join(SOURCE, name), "utf8").replaceAll("\r\n", "\n");
  const sources = readdirSync(SOURCE)
    .filter((name) => name.endsWith(".ttl"))
    .sort()
    .map((name) => [name.slice(0, -".ttl".length), read(name)]);
  return renderSchemaSite(
    JSON.parse(read("index.json")) as SchemaIndex,
    Object.fromEntries(sources) as Record<string, string>,
    read("page.html"),
  );
}

if (import.meta.main) {
  rmSync(OUTPUT, { recursive: true, force: true });
  mkdirSync(OUTPUT, { recursive: true });
  for (const [path, content] of Object.entries(schemaSite())) {
    writeFileSync(join(OUTPUT, path), content);
  }
  console.log(`wrote ${OUTPUT}`);
}

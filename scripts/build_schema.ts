/**
 * Builds https://schema.wazoo.dev/ from the Turtle files in `schema/`.
 *
 * `wazoo.ttl` has the wiki terms, `https://schema.wazoo.dev/<term>`. They are on
 * the root page, and each term's IRI redirects there. Every other file is one
 * project's vocabulary, with its page at `/<project>`.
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
import { indexIntro, pageHtml, projectIntro } from "./schema_page.ts";
import {
  NAMESPACE,
  readVocabulary,
  type Vocabulary,
} from "./schema_vocabulary.ts";

const SOURCE = fromFileUrl(new URL("../schema/", import.meta.url));
const OUTPUT = join(SOURCE, "_site");

/** The file with the wiki terms. */
const WIKI = "wazoo";

/**
 * IRIs outside the vocabulary that still lead somewhere useful. The issue that
 * asked for this page shortened `synced_at` to `synced`.
 */
const EXTRA_REDIRECTS: Readonly<Record<string, string>> = {
  synced: "synced_at",
};

/** Paths that no wiki term may take, for the pages of projects without one yet. */
const RESERVED = ["botfile", "index", "wboard", "wiki", WIKI];

/** The files of the site, by path. */
export type SchemaSite = Readonly<Record<string, string>>;

/** Wiki terms and project pages share the paths directly under the root. */
export function checkPaths(
  wikiTerms: readonly string[],
  projects: readonly string[],
): void {
  const badName = projects.find((name) => !/^[a-z][a-z0-9-]*$/.test(name));
  if (badName !== undefined) throw new Error(`Bad project name: ${badName}`);
  const taken = new Set([...RESERVED, ...projects]);
  const clash = [...wikiTerms, ...Object.keys(EXTRA_REDIRECTS)].find((term) =>
    taken.has(term.toLowerCase()),
  );
  if (clash !== undefined) {
    throw new Error(`/${clash} can't be both a wiki term and a project page`);
  }
}

function rdfHeaders(path: string, file: string): string {
  return `${path}
  Link: </${file}.ttl>; rel="alternate"; type="text/turtle", </${file}.jsonld>; rel="alternate"; type="application/ld+json"
/${file}.ttl
  ! Content-Type
  Content-Type: text/turtle; charset=utf-8
/${file}.jsonld
  ! Content-Type
  Content-Type: application/ld+json
`;
}

/** Every file of the site, from Turtle files by name and the page template. */
export function renderSchemaSite(
  sources: Readonly<Record<string, string>>,
  template: string,
): SchemaSite {
  const { [WIKI]: wikiTurtle = "", ...others } = sources;
  const wiki = readVocabulary(NAMESPACE, wikiTurtle);
  const projects = Object.entries(others).map(
    ([name, turtle]) =>
      [name, readVocabulary(NAMESPACE + name, turtle)] as const,
  );
  const names = wiki.terms.map(({ name }) => name);
  checkPaths(names, Object.keys(others));

  const site: Record<string, string> = {};
  const add = (
    page: string,
    file: string,
    vocabulary: Vocabulary,
    intro: string,
  ) => {
    site[`${page}.html`] = pageHtml(template, vocabulary, file, intro);
    site[`${file}.ttl`] = vocabulary.turtle;
    site[`${file}.jsonld`] = vocabulary.jsonLd;
  };
  add("index", WIKI, wiki, indexIntro(projects.map(([, project]) => project)));
  for (const [name, project] of projects) {
    add(name, name, project, projectIntro(project));
  }
  const redirects = [
    ...names.map((name) => [name, name]),
    ...Object.entries(EXTRA_REDIRECTS),
  ];
  site._redirects = redirects
    .map(([from, to]) => `/${from} /#${to} 303\n`)
    .join("");
  site._headers = [
    "/*\n  Access-Control-Allow-Origin: *\n",
    rdfHeaders("/", WIKI),
    ...projects.map(([name]) => rdfHeaders(`/${name}`, name)),
  ].join("");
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

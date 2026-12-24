/** The paths of https://schema.wazoo.dev/: what is where, and what redirects. */

/** The file with the wiki terms. */
export const WIKI = "wazoo";

/**
 * IRIs outside the vocabulary that still lead somewhere useful. The issue that
 * asked for this page shortened `synced_at` to `synced`.
 */
const EXTRA_REDIRECTS: Readonly<Record<string, string>> = {
  synced: "synced_at",
};

/** Paths that this site uses itself, so no project file may have the name. */
const OWN_PAGES = ["index", "wiki"];

/** Paths that no wiki term may take, for the pages of projects without one yet. */
const RESERVED = ["botfile", "wboard", WIKI, ...OWN_PAGES];

/** Wiki terms and project pages share the paths directly under the root. */
export function checkPaths(
  wikiTerms: readonly string[],
  projects: readonly string[],
): void {
  const badName = projects.find(
    (name) => !/^[a-z][a-z0-9-]*$/.test(name) || OWN_PAGES.includes(name),
  );
  if (badName !== undefined) throw new Error(`Bad project name: ${badName}`);
  const taken = new Set([...RESERVED, ...projects]);
  const clash = [...wikiTerms, ...Object.keys(EXTRA_REDIRECTS)].find((term) =>
    taken.has(term.toLowerCase()),
  );
  if (clash !== undefined) {
    throw new Error(`/${clash} can't be both a wiki term and a project page`);
  }
}

/** The `_headers` rules for a page and its two RDF files. */
export function rdfHeaders(path: string, file: string): string {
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

/** The `_redirects` rules: each wiki term leads to its place on `/wiki`. */
export function redirects(wikiTerms: readonly string[]): string {
  const paths = [
    ...wikiTerms.map((name) => [name, name]),
    ...Object.entries(EXTRA_REDIRECTS),
  ];
  return paths.map(([from, to]) => `/${from} /wiki#${to} 303\n`).join("");
}

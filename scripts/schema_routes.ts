/** The headers and redirects of https://schema.wazoo.dev/. */

/** The `_headers` rules for the page and the RDF files. */
export function headers(files: readonly string[]): string {
  const rdf = files.map((file) => {
    const type = file.endsWith(".ttl")
      ? "text/turtle; charset=utf-8"
      : "application/ld+json";
    return `/${file}\n  ! Content-Type\n  Content-Type: ${type}\n`;
  });
  return `/*
  Access-Control-Allow-Origin: *
/
  Link: </wazoo.ttl>; rel="alternate"; type="text/turtle", </wazoo.jsonld>; rel="alternate"; type="application/ld+json"
${rdf.join("")}`;
}

/** What `redirects` needs to know about the terms. */
export interface Paths {
  /** The names of the terms. */
  readonly terms: readonly string[];
  /** The replaced terms that were at `/<name>`, with their place on the page. */
  readonly replaced: Readonly<Record<string, string>>;
  /** The projects that had a page at `/<project>`. */
  readonly projects: readonly string[];
}

/**
 * The `_redirects` rules. Each term leads to its place on the page, and so does
 * every address of the site before it had one page: a page for each project, and
 * `/wiki` for the wiki terms, whose `#<term>` the browser keeps.
 */
export function redirects({ terms, replaced, projects }: Paths): string {
  const taken = projects.find((project) => terms.includes(project));
  if (taken !== undefined) {
    throw new Error(`/${taken} can't be both a term and an old project page`);
  }
  const rules = [
    ...terms.map((name) => [name, `/#${name}`]),
    ...Object.entries(replaced).map(([name, id]) => [name, `/#${id}`]),
    ...projects.flatMap((project) => [
      [project, `/#old-${project}`],
      [`${project}.ttl`, "/replaced.ttl"],
      [`${project}.jsonld`, "/replaced.jsonld"],
    ]),
    ["wiki", "/"],
    // The issue that asked for this site shortened `synced_at`.
    ["synced", "/#old-wiki-synced_at"],
    ["index.ttl", "/wazoo.ttl"],
    ["index.jsonld", "/wazoo.jsonld"],
  ];
  return rules.map(([from, to]) => `/${from} ${to} 303\n`).join("");
}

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
  /** The replaced terms that were at `/<name>`, with their place on the index page. */
  readonly replaced: Readonly<Record<string, string>>;
  /** The projects that had a page at `/<project>`. */
  readonly projects: readonly string[];
}

/**
 * The `_redirects` rules. Each term has a page of its own, so only the older
 * addresses lead to a place on the index page: the replaced terms, a page for
 * each project, and `/wiki` for the wiki terms, whose `#<term>` the browser
 * keeps. A redirect would hide the page of a term with the same address.
 */
export function redirects({ terms, replaced, projects }: Paths): string {
  const rules = [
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
  ] as [string, string][];
  const taken = rules.find(([from]) => terms.includes(from));
  if (taken !== undefined) {
    throw new Error(`/${taken[0]} can't be both a term and an old address`);
  }
  return rules.map(([from, to]) => `/${from} ${to} 303\n`).join("");
}

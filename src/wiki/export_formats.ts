/** DEFAULT_EXPORT_FORMAT selects the format when the caller omits it. */
export const DEFAULT_EXPORT_FORMAT = "json";

/** EXPORT_FORMATS lists canonical names for help and validation. */
export const EXPORT_FORMATS = [
  DEFAULT_EXPORT_FORMAT,
  "json-ld",
  "turtle",
  "xml",
  "n3",
  "nt",
  "trig",
  "nquads",
] as const;

/** ExportFormat is a canonical format name after alias resolution. */
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/** RAW_FORMATS identifies formats that emit unwrapped RDF for a single file. */
export const RAW_FORMATS = new Set<ExportFormat>([
  "turtle",
  "xml",
  "n3",
  "nt",
  "trig",
  "nquads",
]);

/**
 * FORMAT_ALIASES maps media types and shorthand to canonical export names.
 *
 * `application/sparql-results+xml` is deliberately absent. It serializes a
 * SPARQL *result set*, not an RDF graph, so it is not an alias for RDF/XML
 * even though both are `+xml`. `sparql_service.ts` serves result sets as
 * `application/sparql-results+json` only. Aliasing it here would route a
 * result-set request to the RDF/XML serializer and report the deferred-writer
 * error, which describes the wrong problem. Left unmapped, it fails as an
 * unknown export format, which is actionable.
 */
export const FORMAT_ALIASES: Readonly<Record<string, ExportFormat>> =
  Object.assign(
    // A null prototype, so a format literally named `constructor` or `toString`
    // resolves to nothing instead of inheriting `Object.prototype` members. The
    // lookup below is fed a raw user-supplied string, so the inherited members
    // were reachable as bogus exports.
    Object.create(null) as Record<string, ExportFormat>,
    {
      "application/json": "json",
      dict: "json", // Deprecated for one release cycle (wiki#464).
      "application/ld+json": "json-ld",
      "application/n-quads": "nquads",
      "application/n-triples": "nt",
      "application/rdf+xml": "xml",
      "rdf+xml": "xml",
      "rdf/xml": "xml",
      "application/trig": "trig",
      "application/x-turtle": "turtle",
      jsonld: "json-ld",
      "n-quads": "nquads",
      "n-triples": "nt",
      nq: "nquads",
      ntriples: "nt",
      rdf: "xml",
      "text/n3": "n3",
      "text/turtle": "turtle",
      tt: "turtle",
      ttl: "turtle",
    } as const,
  );

/** exportHelp returns the usage text for wiki export. */
export function exportHelp(): string {
  const formats = EXPORT_FORMATS.map((name) => {
    if (name === DEFAULT_EXPORT_FORMAT) return `${name} (default)`;
    if (name === "xml") return "xml (deferred)";
    return name;
  });
  return `Usage: wiki export [OPTIONS] [FILES]...

Export frontmatter and derived metadata as JSON or RDF.

Options:
  -o, --output PATH   File to write serialized output
  -f, --format FORMAT ${formats.join(", ")}
                      application/json is an alias for json.
      --mode MODE     expanded or compacted JSON-LD`;
}

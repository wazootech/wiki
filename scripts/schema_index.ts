/**
 * The index of https://schema.wazoo.dev/: `schema/index.json` says which
 * vocabularies there are, and this writes them as a page and as Turtle.
 */
import { escapeHtml } from "../src/wiki/theme.ts";
import { link } from "./schema_page.ts";
import {
  STATUS,
  type External,
  type IndexEntry,
  type SchemaIndex,
  type Status,
} from "./schema_types.ts";
import { NAMESPACE, type Vocabulary } from "./schema_vocabulary.ts";

/** One entry of the index, as the page and the Turtle show it. */
export interface Listing {
  /** The IRI of the vocabulary. */
  readonly iri: string;
  readonly title: string;
  readonly description: string;
  readonly status: Status;
  readonly page: string;
  /** The Turtle and JSON-LD files. */
  readonly files: readonly [string, string];
  readonly namespaces: readonly string[];
  readonly terms: number;
}

/** The listing of a vocabulary of this site. */
export function ownListing(
  vocabulary: Vocabulary,
  file: string,
  { status, page = file }: IndexEntry,
): Listing {
  const { iri, title, description, namespaces, terms } = vocabulary;
  return {
    iri,
    title,
    description,
    status,
    namespaces,
    page: NAMESPACE + page,
    files: [`${NAMESPACE}${file}.ttl`, `${NAMESPACE}${file}.jsonld`],
    terms: terms.length,
  };
}

/** The listing of a vocabulary that another site publishes. */
export function externalListing(external: External, status: Status): Listing {
  const { url, namespace, title, description, terms } = external;
  return {
    iri: url,
    page: url,
    title,
    description,
    status,
    terms,
    files: [`${url}.ttl`, `${url}.jsonld`],
    namespaces: [namespace],
  };
}

/** The index as Turtle: a DCAT catalog with one dataset for each vocabulary. */
export function indexTurtle(
  { title, description }: SchemaIndex,
  listings: readonly Listing[],
): string {
  const text = (value: string) => JSON.stringify(value);
  const iris = (values: readonly string[]) =>
    values.map((value) => `<${value}>`).join(", ");
  const entries = listings.map(
    (listing) => `
<${listing.iri}>
  a dcat:Dataset ;
  dcterms:title ${text(listing.title)} ;
  dcterms:description ${text(listing.description)} ;
  schema:creativeWorkStatus ${text(listing.status)} ;
  dcat:landingPage <${listing.page}> ;
  void:uriSpace ${listing.namespaces.map(text).join(", ")} ;
  void:dataDump ${iris(listing.files)} .
`,
  );
  return `# Made by scripts/build_schema.ts from schema/index.json.

@prefix dcat: <http://www.w3.org/ns/dcat#> .
@prefix dcterms: <http://purl.org/dc/terms/> .
@prefix schema: <https://schema.org/> .
@prefix void: <http://rdfs.org/ns/void#> .

<${NAMESPACE}#catalog>
  a dcat:Catalog ;
  dcterms:title ${text(title)} ;
  dcterms:description ${text(description)} ;
  dcat:dataset ${iris(listings.map(({ iri }) => iri))} .
${entries.join("")}`;
}

function listingHtml(listing: Listing): string {
  const [turtle, jsonLd] = listing.files.map((url) =>
    url.replace(NAMESPACE, "/"),
  ) as [string, string];
  const count = `${listing.terms} ${listing.terms === 1 ? "term" : "terms"}`;
  const namespaces = listing.namespaces
    .map((iri) => `<code>${escapeHtml(iri)}</code>`)
    .join("<br />");
  return `    <section>
      <h2>${link(listing.page.replace(NAMESPACE, "/"), listing.title)}</h2>
      <p>${escapeHtml(listing.description)}</p>
      <dl><dt>Namespace</dt><dd>${namespaces}</dd><dt>Terms</dt><dd>${count}, ${listing.status}</dd><dt>Files</dt><dd>${link(turtle, "Turtle")}, ${link(jsonLd, "JSON-LD")}</dd></dl>
    </section>`;
}

/**
 * The entries of the index page. The wiki terms were on this page before, so a
 * short script sends an old `/#<term>` link on to `/wiki#<term>`.
 */
export function indexEntries(
  listings: readonly Listing[],
  wikiTerms: readonly string[],
): string {
  const statuses = Object.entries(STATUS).map(
    ([status, meaning]) => `      <li>${status}: ${meaning}</li>`,
  );
  return `${listings.map(listingHtml).join("\n")}
    <section>
      <h2>What the words mean</h2>
      <ul>
${statuses.join("\n")}
      </ul>
      <p>The IRI of a published term never changes.</p>
    </section>
    <script>
      if (${JSON.stringify(wikiTerms)}.includes(location.hash.slice(1)))
        location.replace("/wiki" + location.hash);
    </script>`;
}

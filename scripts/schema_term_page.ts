/** The HTML of one term: its section of the index page, and its own page. */
import { escapeHtml } from "../src/wiki/theme.ts";
import { compact, PREFIXES, type SchemaTerm } from "./schema_vocabulary.ts";

function link(url: string, text = url): string {
  return `<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>`;
}

/**
 * A term with a prefix, as a link to where it is defined. Our own terms are at
 * `ours` plus their name: `#` within the index page, `/` for their own pages.
 */
export function termLink(name: string, ours: "#" | "/" = "#"): string {
  const [prefix, local] = name.split(":") as [keyof typeof PREFIXES, string];
  if (prefix === "wazoo") return link(ours + local, name);
  const namespace = PREFIXES[prefix];
  if (namespace === undefined) throw new Error(`No prefix for ${name}`);
  return link(namespace + local, name);
}

/** Terms with a prefix, as links with commas between. */
export function termLinks(
  names: readonly string[],
  ours: "#" | "/" = "#",
): string {
  return names.map((name) => termLink(name, ours)).join(", ");
}

/** Fills in the `%slot%`s of a template. */
export function fill(
  template: string,
  slots: Readonly<Record<string, string>>,
): string {
  return template.replace(/%\w+%/g, (slot) => slots[slot] ?? slot);
}

/** JSON-LD for a script element, which a `<` could otherwise end early. */
export function embedJsonLd(jsonLd: string): string {
  return jsonLd.trim().replaceAll("<", "\\u003c");
}

/** What the facts about a term come from, besides the term. */
export interface FactSources {
  readonly terms: readonly SchemaTerm[];
  /** The properties to use with each class, as in `site.json`. */
  readonly classes: Readonly<Record<string, string>>;
}

function factsHtml(
  term: SchemaTerm,
  { terms, classes }: FactSources,
  ours: "#" | "/",
): string {
  const name = `wazoo:${term.name}`;
  const usedOn = Object.keys(classes).filter((each) =>
    classes[each]!.split(" ").includes(name),
  );
  const kinds = terms.filter(({ parent }) => parent === term.iri);
  const facts = [
    ["IRI", link(term.iri)],
    ["Kind of", term.parent && termLink(compact(term.parent), ours)],
    [
      "Kinds",
      termLinks(
        kinds.map(({ iri }) => compact(iri)),
        ours,
      ),
    ],
    ["Value", term.range && escapeHtml(compact(term.range))],
    ["Use with", termLinks(classes[name]?.split(" ") ?? [], ours)],
    ["Used on", termLinks(usedOn, ours)],
    ["Guide", term.seeAlso && link(term.seeAlso)],
  ].filter(([, value]) => value);
  return facts
    .map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`)
    .join("");
}

/** The section about a term on the index page. */
export function termHtml(term: SchemaTerm, sources: FactSources): string {
  return `    <section id="${term.name}">
      <h3>wazoo:${term.name}</h3>
      <p>${escapeHtml(term.comment)}</p>
      <dl>${factsHtml(term, sources, "#")}</dl>
    </section>`;
}

/** What the page of one term shows. */
export interface TermPageContent extends FactSources {
  readonly term: SchemaTerm;
  /** The title of the vocabulary. */
  readonly title: string;
  /** The triples about the term. */
  readonly jsonLd: string;
}

/** Fills in `schema/term.html`. */
export function termPageHtml(template: string, page: TermPageContent): string {
  const { term, title, jsonLd } = page;
  return fill(template, {
    "%id%": term.name,
    "%name%": `wazoo:${term.name}`,
    "%iri%": escapeHtml(term.iri),
    "%title%": escapeHtml(title),
    "%comment%": escapeHtml(term.comment),
    "%facts%": factsHtml(term, page, "/"),
    "%jsonld%": embedJsonLd(jsonLd),
  });
}

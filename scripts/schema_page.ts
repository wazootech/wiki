/** The HTML of the pages of https://schema.wazoo.dev/. */
import { escapeHtml } from "../src/wiki/theme.ts";
import { STATUS, type IndexEntry } from "./schema_types.ts";
import {
  compact,
  NAMESPACE,
  type SchemaTerm,
  type Vocabulary,
} from "./schema_vocabulary.ts";

/** An HTML link. */
export function link(url: string, text = url): string {
  return `<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>`;
}

function code(text: string): string {
  return `<code>${escapeHtml(text)}</code>`;
}

function termHtml(term: SchemaTerm): string {
  const own = term.iri.startsWith(NAMESPACE);
  // Other IRIs identify a term but have no page of their own to link to.
  const iri = own ? link(term.iri) : code(term.iri);
  const facts = [`<dt>IRI</dt><dd>${iri}</dd>`];
  if (term.range !== null) {
    facts.push(`<dt>Value</dt><dd>${escapeHtml(compact(term.range))}</dd>`);
  }
  if (term.seeAlso !== null) {
    facts.push(`<dt>Guide</dt><dd>${link(term.seeAlso)}</dd>`);
  }
  return `    <section id="${escapeHtml(term.name)}">
      <h2>${escapeHtml(own ? compact(term.iri) : term.name)}</h2>
      <p>${escapeHtml(term.comment)}</p>
      <dl>${facts.join("")}</dl>
    </section>`;
}

/** What a vocabulary's page says before its terms. */
export function vocabularyIntro(
  vocabulary: Vocabulary,
  { status }: IndexEntry,
): string {
  const { description, namespaces, source, version } = vocabulary;
  const facts = [
    ["Namespace", namespaces.map(code).join("<br />")],
    ["Status", `${status}: ${STATUS[status]}`],
    ...(version === null ? [] : [["Version", escapeHtml(version)]]),
    ...(source === null ? [] : [["Project", link(source)]]),
  ].map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`);
  return `    <p><a href="/">All Wazoo vocabularies</a></p>
    <p>${escapeHtml(description)}</p>
    <dl>${facts.join("")}</dl>`;
}

/** The terms of a vocabulary, and then the IRIs that are not terms. */
export function vocabularyTerms(
  { terms }: Vocabulary,
  { notes }: IndexEntry,
): string {
  const sections = terms.map(termHtml);
  if (notes !== undefined) {
    const items = Object.entries(notes.items).map(
      ([iri, text]) => `<dt>${code(iri)}</dt><dd>${escapeHtml(text)}</dd>`,
    );
    sections.push(`    <section>
      <h2>${escapeHtml(notes.title)}</h2>
      <dl class="notes">${items.join("")}</dl>
    </section>`);
  }
  return sections.join("\n");
}

/** What fills the slots of `schema/page.html`. */
export interface Page {
  readonly title: string;
  readonly description: string;
  /** The page's own address. */
  readonly url: string;
  /** The page's RDF is at `/<file>.ttl` and `/<file>.jsonld`. */
  readonly file: string;
  /** The file in `schema/` that the page is made from. */
  readonly source: string;
  readonly intro: string;
  readonly body: string;
  readonly jsonLd: string;
}

/** Fills in `schema/page.html`. */
export function pageHtml(template: string, page: Page): string {
  const slots: Readonly<Record<string, string>> = {
    "%title%": escapeHtml(page.title),
    "%description%": escapeHtml(page.description),
    "%url%": escapeHtml(page.url),
    "%file%": escapeHtml(page.file),
    "%source%": escapeHtml(page.source),
    "%intro%": page.intro,
    "%body%": page.body,
    // `<` could otherwise end the script element early.
    "%jsonld%": page.jsonLd.trim().replaceAll("<", "\\u003c"),
  };
  return template.replace(/%\w+%/g, (slot) => slots[slot] ?? slot);
}

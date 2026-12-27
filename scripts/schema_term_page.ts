/** The HTML of the page of one term, at its IRI. */
import { escapeHtml } from "../src/wiki/theme.ts";
import {
  embedJsonLd,
  factsHtml,
  type FactSources,
  fill,
  replacedId,
  termLink,
  valueText,
} from "./schema_term_html.ts";
import {
  compact,
  type ReplacedTerm,
  type SchemaTerm,
  type Vocabulary,
} from "./schema_vocabulary.ts";

/** What the page of one term shows. */
export interface TermPageContent extends FactSources {
  readonly term: SchemaTerm;
  readonly vocabulary: Vocabulary;
  /** What the standard properties of our classes say. */
  readonly standard: Readonly<Record<string, string>>;
  /** The older terms that this one replaces. */
  readonly replaced: readonly ReplacedTerm[];
  /** The text of the example that shows the term. */
  readonly example: string;
  /** The triples about the term. */
  readonly jsonLd: string;
}

/** The properties of a class, or of the class that it is a kind of. */
function propertiesHtml({ term, terms, classes, standard }: TermPageContent) {
  const names =
    classes[`wazoo:${term.name}`] ?? classes[compact(term.parent ?? "")];
  if (names === undefined || term.kind !== "Class") return "";
  const rows = names.split(" ").map((name) => {
    const ours = terms.find(({ iri }) => compact(iri) === name);
    const text = ours?.comment ?? standard[name];
    if (text === undefined) throw new Error(`site.json: what is ${name}?`);
    const value = ours ? ` (${escapeHtml(valueText(ours))})` : "";
    return `<dt>${termLink(name, "/")}${value}</dt><dd>${escapeHtml(text)}</dd>`;
  });
  return `<h2>Properties</h2>\n    <dl class="notes">${rows.join("\n")}</dl>`;
}

function replacesHtml({ replaced }: TermPageContent): string {
  if (replaced.length === 0) return "";
  const rows = replaced.map((old) => {
    const name = `<a href="/#${replacedId(old)}">${escapeHtml(old.iri)}</a>`;
    const text = [old.comment, old.note].filter(Boolean).join(" ");
    return `<dt>${name}</dt><dd>${escapeHtml(text)}</dd>`;
  });
  return `<h2>Replaces</h2>
    <p>Stored data can still have these older terms, so read both.</p>
    <dl class="notes">${rows.join("\n")}</dl>`;
}

/** Fills in `schema/term.html`. */
export function termPageHtml(template: string, page: TermPageContent): string {
  const { term, vocabulary, jsonLd } = page;
  return fill(template, {
    "%id%": term.name,
    "%name%": `wazoo:${term.name}`,
    "%iri%": escapeHtml(term.iri),
    "%kind%": term.kind,
    "%title%": escapeHtml(vocabulary.title),
    "%version%": escapeHtml(vocabulary.version),
    "%comment%": escapeHtml(term.comment),
    "%facts%": factsHtml(term, page, "/"),
    "%example%": escapeHtml(page.example.trim()),
    "%properties%": propertiesHtml(page),
    "%replaces%": replacesHtml(page),
    "%jsonld%": embedJsonLd(jsonLd),
  });
}

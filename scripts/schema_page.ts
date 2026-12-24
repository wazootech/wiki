/** The HTML of the pages of https://schema.wazoo.dev/. */
import { escapeHtml } from "../src/wiki/theme.ts";
import {
  compact,
  NAMESPACE,
  type SchemaTerm,
  type Vocabulary,
} from "./schema_vocabulary.ts";

function link(url: string, text = url): string {
  return `<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>`;
}

function termHtml(term: SchemaTerm): string {
  const own = term.iri.startsWith(NAMESPACE);
  // Other IRIs identify a term but have no page of their own to link to.
  const iri = own ? link(term.iri) : `<code>${escapeHtml(term.iri)}</code>`;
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

/** What the wiki page says before its terms: what `wazoo:` is, and an index. */
export function indexIntro(projects: readonly Vocabulary[]): string {
  const items = projects.map(
    ({ iri, title, description }) =>
      `      <li>${link(iri.slice(NAMESPACE.length - 1), title)}: ${escapeHtml(description)}</li>`,
  );
  return `    <p>
      These are the terms that <a href="https://wiki.wazoo.dev/">Wiki CLI</a> and
      its wikis use in page frontmatter with the <code>wazoo:</code> prefix, which
      stands for <code>${NAMESPACE}</code>.
    </p>
    <p>Other Wazoo projects have their own terms:</p>
    <ul>
${items.join("\n")}
    </ul>`;
}

/** What a project's page says before its terms. */
export function projectIntro(vocabulary: Vocabulary): string {
  const moved = vocabulary.terms.some(
    ({ iri }) => !iri.startsWith(`${vocabulary.iri}#`),
  );
  const note = `
    <p>
      Use each IRI exactly as it is written here. These are the ones that the code
      and stored data use today. They are not under <code>${escapeHtml(vocabulary.iri)}#</code>.
    </p>`;
  return `    <p>${escapeHtml(vocabulary.description)}</p>${moved ? note : ""}
    <p>
      Version ${escapeHtml(vocabulary.version ?? "")}.
      ${link(vocabulary.source ?? "", "Project")}.
      <a href="/">All Wazoo vocabularies</a>.
    </p>`;
}

/** Fills in `schema/page.html` for one vocabulary, whose files are `/<file>.*`. */
export function pageHtml(
  template: string,
  vocabulary: Vocabulary,
  file: string,
  intro: string,
): string {
  const slots: Readonly<Record<string, string>> = {
    "%title%": escapeHtml(vocabulary.title),
    "%description%": escapeHtml(vocabulary.description),
    "%iri%": escapeHtml(vocabulary.iri),
    "%file%": escapeHtml(file),
    "%intro%": intro,
    "%terms%": vocabulary.terms.map(termHtml).join("\n"),
    // `<` could otherwise end the script element early.
    "%jsonld%": vocabulary.jsonLd.trim().replaceAll("<", "\\u003c"),
  };
  return template.replace(/%\w+%/g, (slot) => slots[slot] ?? slot);
}

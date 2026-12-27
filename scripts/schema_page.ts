/** The HTML of the index page, https://schema.wazoo.dev/. */
import { escapeHtml } from "../src/wiki/theme.ts";
import {
  embedJsonLd,
  fill,
  termHtml,
  termLink,
  termLinks,
} from "./schema_term_page.ts";
import {
  compact,
  NAMESPACE,
  type ReplacedTerm,
  type Vocabulary,
} from "./schema_vocabulary.ts";

/** `schema/site.json`: how the page arranges the terms. */
export interface SiteInfo {
  /** The names of the terms in each group, with spaces between. */
  readonly groups: Readonly<Record<string, string>>;
  /** The properties to use with a class, all with a prefix. */
  readonly classes: Readonly<Record<string, string>>;
  /** The titles of the projects with replaced terms. */
  readonly projects: Readonly<Record<string, string>>;
  /** IRIs that are not terms, by their pattern, with what each one means. */
  readonly identifiers: Readonly<Record<string, string>>;
}

/** Everything that the page shows. */
export interface PageContent {
  readonly vocabulary: Vocabulary;
  readonly replaced: readonly ReplacedTerm[];
  readonly info: SiteInfo;
  readonly jsonLd: string;
}

/** The place of a replaced term on the page. */
export function replacedId({ project, name }: ReplacedTerm): string {
  return `old-${project || "wiki"}-${name}`;
}

function groupsHtml({ vocabulary, info }: PageContent): string {
  const terms = new Map(vocabulary.terms.map((term) => [term.name, term]));
  const sources = { terms: vocabulary.terms, classes: info.classes };
  const groups = Object.entries(info.groups).map(([title, names]) => {
    const sections = names.split(" ").map((name) => {
      const term = terms.get(name);
      if (!terms.delete(name)) throw new Error(`site.json: ${name}?`);
      return termHtml(term!, sources);
    });
    return `    <h2>${escapeHtml(title)}</h2>\n${sections.join("\n")}`;
  });
  if (terms.size > 0) {
    throw new Error(`Not in a group of site.json: ${[...terms.keys()]}`);
  }
  return groups.join("\n");
}

function classesHtml({ classes }: SiteInfo): string {
  const rows = Object.entries(classes)
    .filter(([name]) => !name.startsWith("wazoo:"))
    .map(
      ([name, properties]) =>
        `<dt>${termLink(name)}</dt><dd>${termLinks(properties.split(" "))}</dd>`,
    );
  return `<dl class="notes">${rows.join("\n")}</dl>`;
}

function replacedHtml(term: ReplacedTerm): string {
  const by = term.replacedBy && `→ ${termLink(compact(term.replacedBy))}`;
  const note = term.note && ` ${escapeHtml(term.note)}`;
  return `<dt id="${replacedId(term)}"><code>${escapeHtml(term.iri)}</code></dt><dd>${by ?? "No replacement."}${note ?? ""}<br /><small>${escapeHtml(term.comment)}</small></dd>`;
}

function projectsHtml({ replaced, info }: PageContent): string {
  return Object.entries(info.projects)
    .map(([project, title]) => {
      const terms = replaced.filter((term) => term.project === project);
      return `    <h3 id="old-${project || "wiki"}">${escapeHtml(title)}</h3>
      <dl class="notes">${terms.map(replacedHtml).join("\n")}</dl>`;
    })
    .join("\n");
}

/** Fills in `schema/page.html`. */
export function pageHtml(template: string, content: PageContent): string {
  const { vocabulary, info, jsonLd } = content;
  const identifiers = Object.entries(info.identifiers).map(
    ([iri, text]) =>
      `<dt><code>${escapeHtml(iri)}</code></dt><dd>${escapeHtml(text)}</dd>`,
  );
  const slots: Readonly<Record<string, string>> = {
    "%title%": escapeHtml(vocabulary.title),
    "%description%": escapeHtml(vocabulary.description),
    "%version%": escapeHtml(vocabulary.version),
    "%url%": NAMESPACE,
    "%groups%": groupsHtml(content),
    "%classes%": classesHtml(info),
    "%replaced%": projectsHtml(content),
    "%identifiers%": identifiers.join("\n"),
    "%jsonld%": embedJsonLd(jsonLd),
  };
  return fill(template, slots);
}

import type { Config } from "./config.ts";
import { describeText } from "./describe.ts";
import { type QueryFormat, runQuery } from "./format.ts";
import { loadQueryGraph } from "./graph.ts";
import { resolvePath } from "./jqfilter.ts";

export interface QueryOptions {
  readonly format?: QueryFormat;
  readonly noInference?: boolean;
  readonly reload?: boolean;
  readonly cache?: boolean;
  readonly jq?: string | null;
  readonly pretty?: boolean;
}

// SPARQL PN_PREFIX starts with PN_CHARS_BASE and allows interior dots.
const PREFIX_START = String.raw`A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}`;
const PREFIX_CONTINUE =
  PREFIX_START + String.raw`_0-9\u00B7\u0300-\u036F\u203F-\u2040-`;
const PREFIX_NAME = new RegExp(
  `^(?:[${PREFIX_START}](?:[.${PREFIX_CONTINUE}]*[${PREFIX_CONTINUE}])?)?$`,
  "u",
);

function withDefaultPrefixes(
  query: string,
  namespaces: ReadonlyMap<string, string>,
): string {
  const declarations: string[] = [];
  for (const [prefix, iri] of namespaces) {
    // JSON-LD context terms need not be valid SPARQL PREFIX declarations.
    if (
      !PREFIX_NAME.test(prefix) ||
      /[<>"{}|^`\\]/u.test(iri) ||
      [...iri].some((character) => character <= " ")
    ) {
      continue;
    }
    declarations.push(`PREFIX ${prefix}: <${iri}>`);
  }
  // Later declarations in the query take precedence in the SPARQL parser.
  return [...declarations, query].join("\n");
}

/** queryWiki evaluates a query using the wiki's configured namespaces. */
export async function queryWiki(
  config: Config,
  sparqlQuery: string,
  options: QueryOptions,
): Promise<string> {
  const graph = await loadQueryGraph(config, sparqlQuery, {
    infer: !(options.noInference ?? false),
    reload: options.reload ?? false,
    diskCache: options.cache ?? false,
  });
  const result = await runQuery(
    graph,
    withDefaultPrefixes(sparqlQuery, config.namespaces),
    {
      format:
        options.jq !== undefined && options.jq !== null
          ? "json"
          : (options.format ?? "table"),
      baseIri: config.base_iri,
      pretty: options.pretty ?? false,
    },
  );
  if (options.jq === undefined || options.jq === null) return result;
  return resolvePath(JSON.parse(result), options.jq)
    .map(describeText)
    .join("\n");
}

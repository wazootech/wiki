import { extname, resolve } from "@std/path";
import { cliConsole, cliResult } from "./cli_flags.ts";
import type { Config } from "./config.ts";
import { documentIri, loadGraph } from "./graph.ts";
import { documentDataFromPath } from "./parser.ts";
import { iterDocumentFiles, routeForDocumentFile } from "./paths.ts";
import { LinkIndex } from "./wiki_links.ts";

interface ImpactOptions {
  page: string;
  depth: number;
}

const usage = "Usage: wiki impact PAGE [--depth N] [--json]";

function invalid(message: string) {
  cliConsole.error(message + "\n" + usage);
  return 2;
}

/** parseImpact accepts a document path or route and an optional hop limit. */
export function parseImpact(args: readonly string[]): ImpactOptions | number {
  let page: string | undefined;
  let depth = Infinity;
  for (let index = 0; index < args.length; index++) {
    const token = args[index]!;
    if (token === "--help" || token === "-h") {
      cliConsole.log(
        usage +
          "\nList dependent pages by shortest distance. Depth 1 shows direct references.",
      );
      return 0;
    }
    if (token === "--depth" || token.startsWith("--depth=")) {
      const value = token === "--depth" ? args[++index] : token.slice(8);
      depth = Number(value);
      if (!Number.isSafeInteger(depth) || depth < 1)
        return invalid("--depth requires a positive integer.");
    } else if (token.startsWith("-") || page !== undefined) {
      return invalid("Unexpected argument: " + token);
    } else page = token;
  }
  return page ? { page, depth } : invalid("Missing page.");
}

function pageIndex(config: Config) {
  const paths = new Map<string, string>();
  const routes = new Map<string, string>();
  for (const file of iterDocumentFiles(config)) {
    const route = routeForDocumentFile(config, file);
    paths.set(route, config.relativeToRoot(file).replaceAll("\\", "/"));
    const iri = documentIri(documentDataFromPath(file) ?? {}, config.context, {
      fileId: route,
      fileExt: extname(file).toLowerCase(),
      includeFileExtension: config.graph.include_file_extension,
    });
    if (iri !== null) routes.set(iri, route);
  }
  return { paths, routes };
}

/** runImpact walks inbound Markdown links and compiled page references breadth first. */
export async function runImpact(
  config: Config,
  options: ImpactOptions,
): Promise<number> {
  const { paths, routes } = pageIndex(config);
  const relative = config
    .relativeToRoot(resolve(config.config_root, options.page))
    .replaceAll("\\", "/");
  const start =
    [...paths].find(([, path]) => path === relative)?.[0] ?? options.page;
  if (!paths.has(start))
    return invalid(options.page + ": not a wiki document.");
  const links = LinkIndex.fromConfig(config);
  const inbound = new Map<string, Set<string>>();
  for (const route of paths.keys())
    inbound.set(route, new Set(links.backlinksTo(route)));
  for (const { subject, object } of await loadGraph(config, { infer: false })) {
    if (subject.termType !== "NamedNode" || object.termType !== "NamedNode")
      continue;
    const from = routes.get(subject.value);
    const to = routes.get(object.value);
    if (from !== undefined && to !== undefined) inbound.get(to)!.add(from);
  }
  const seen = new Set([start]);
  const pages = [];
  let frontier = [start];
  for (let depth = 1; frontier.length && depth <= options.depth; depth++) {
    const next: string[] = [];
    for (const route of frontier) {
      for (const source of inbound.get(route)!) {
        if (seen.has(source)) continue;
        seen.add(source);
        next.push(source);
      }
    }
    frontier = next.sort();
    for (const route of frontier)
      pages.push({ depth, route, path: paths.get(route)! });
  }
  cliResult({ path: paths.get(start), pages });
  for (const page of pages) cliConsole.log(page.depth + "\t" + page.path);
  return 0;
}

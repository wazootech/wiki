import { extname } from "@std/path";

import type { Config } from "./config.ts";
import { documentIri, frontmatterToGraph, rdfSources } from "./graph.ts";
import { documentDataFromPath } from "./parser.ts";
import { iterDocumentFiles, routeForDocumentFile } from "./paths.ts";
import {
  LinkIndex,
  wikiCuriesInMetadata,
  wikiRouteFromCurie,
} from "./wiki_links.ts";

/** impactIndex maps page routes to paths and direct dependents. */
export async function impactIndex(config: Config) {
  const paths = new Map<string, string>();
  const routes = new Map<string, string>();
  const inbound = new Map<string, Set<string>>();
  const links = LinkIndex.fromConfig(config);
  const context = config.context;
  function record(target: string, source: string) {
    const sources = inbound.get(target) ?? new Set<string>();
    sources.add(source);
    inbound.set(target, sources);
  }
  const references = new Map<string, Set<string>>();
  for (const file of iterDocumentFiles(config)) {
    const route = routeForDocumentFile(config, file);
    paths.set(route, config.relativeToRoot(file).replaceAll("\\", "/"));
    for (const source of links.backlinksTo(route)) record(route, source);
    const data = documentDataFromPath(file) ?? {};
    for (const curie of wikiCuriesInMetadata(data)) {
      const target = wikiRouteFromCurie(curie);
      if (target !== null) record(target, route);
    }
    const options = {
      fileId: route,
      fileExt: extname(file).toLowerCase(),
      includeFileExtension: config.graph.include_file_extension,
    };
    const iri = documentIri(data, context, options);
    if (iri !== null) routes.set(iri, route);
    const targets = new Set<string>();
    for (const { object } of frontmatterToGraph(data, config, options)) {
      if (object.termType === "NamedNode") targets.add(object.value);
    }
    references.set(route, targets);
  }
  for (const [source, targets] of references) {
    for (const iri of targets) {
      const target = routes.get(iri);
      if (target !== undefined) record(target, source);
    }
  }
  await addRdfSources(config, routes, record);
  return { paths, inbound };
}

async function addRdfSources(
  config: Config,
  routes: ReadonlyMap<string, string>,
  record: (target: string, source: string) => void,
) {
  for (const { route, quads } of await rdfSources(config)) {
    for (const { subject, object } of quads) {
      if (object.termType !== "NamedNode") continue;
      const target = routes.get(object.value);
      // A Turtle block belongs to its page, even when it describes another subject.
      const source =
        route ??
        (subject.termType === "NamedNode"
          ? routes.get(subject.value)
          : undefined);
      if (target !== undefined && source !== undefined) record(target, source);
    }
  }
}

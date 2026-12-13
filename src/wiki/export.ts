import { basename } from "@std/path";
import { ValueError } from "./errors.ts";
import type { JsonLdDocument } from "jsonld";
import { documentDataFromPath } from "./parser.ts";
import {
  iterDocumentFiles,
  routeForDocumentFile,
  selectDocumentPaths,
} from "./paths.ts";
import type { Config } from "./config.ts";
import { frontmatterToGraph } from "./graph.ts";
import {
  derivedAdditions,
  type DerivedMetadata,
  deriveMetadata,
  deriveMetadataAll,
} from "./derived.ts";

import {
  normalizeFormat,
  serializeRdf,
  UnsupportedFormatError,
} from "./rdf.ts";
import type { ExportResult } from "./schemas/reports.ts";
import {
  DEFAULT_EXPORT_FORMAT,
  EXPORT_FORMATS,
  type ExportFormat,
  FORMAT_ALIASES,
  RAW_FORMATS,
} from "./export_formats.ts";

export { EXPORT_FORMATS, type ExportFormat } from "./export_formats.ts";
export type ExportMode = "expanded" | "compacted";

export interface ExportOptions {
  readonly format?: string;
  readonly mode?: string;
}

export function normalizeExportFormat(format: string): ExportFormat {
  const raw = format.trim().toLowerCase();
  const canonical = Object.hasOwn(FORMAT_ALIASES, raw)
    ? FORMAT_ALIASES[raw]!
    : raw;
  if (EXPORT_FORMATS.includes(canonical as ExportFormat)) {
    return canonical as ExportFormat;
  }
  try {
    normalizeFormat(canonical);
  } catch (error) {
    if (!(error instanceof UnsupportedFormatError)) throw error;
  }
  throw new ValueError(
    `Invalid export format '${format}'. Choose from ${EXPORT_FORMATS.join(
      ", ",
    )}.`,
  );
}

export function normalizeExportMode(mode: string): ExportMode {
  return mode.trim().toLowerCase() === "compacted" ? "compacted" : "expanded";
}

function compactedJsonLdContext(config: Config): Record<string, string> {
  return Object.fromEntries(config.context.namespaces);
}

/**
 * One document, serialized with the metadata the graph derives (wiki#318).
 *
 * The RDF formats compile through {@link frontmatterToGraph} with the derived
 * values, so they match the wiki graph. JSON keeps the frontmatter record and
 * adds derived values under their `schema:` keys only when missing.
 */
async function serializeDocument(
  data: Record<string, unknown>,
  filePath: string,
  config: Config,
  format: ExportFormat,
  mode: ExportMode,
  derived: DerivedMetadata,
): Promise<unknown> {
  if (format === "json") {
    const record: Record<string, unknown> = { ...data };
    for (const addition of derivedAdditions(data, derived, config)) {
      record[addition.key] = addition.value;
    }
    return record;
  }
  const graph = frontmatterToGraph(data, config, {
    fileId: routeForDocumentFile(config, filePath),
    derived,
  });
  const quads = graph.toArray();
  if (format === "json-ld") {
    const expanded = JSON.parse(
      await serializeRdf(quads, format),
    ) as JsonLdDocument;
    const { default: jsonld } = await import("jsonld");
    const flattened = await jsonld.flatten(expanded);
    const context = compactedJsonLdContext(config);
    if (mode !== "compacted" || Object.keys(context).length === 0) {
      return flattened;
    }
    return await jsonld.compact(flattened, context);
  }
  return await serializeRdf(quads, format, { prefixes: config.namespaces });
}

/**
 * One document's frontmatter as compacted JSON-LD, as `wiki export` writes it.
 *
 * `wiki show` reports the graph view of a page next to its raw frontmatter;
 * this keeps that view byte-for-byte the one `export -f json-ld -m compacted`
 * produces rather than a second compiler.
 */
export async function documentJsonLd(
  config: Config,
  filePath: string,
  data: Record<string, unknown>,
  derived?: DerivedMetadata,
): Promise<unknown> {
  return await serializeDocument(
    data,
    filePath,
    config,
    "json-ld",
    "compacted",
    derived ?? (await deriveMetadata(filePath)),
  );
}

export async function exportFrontmatter(
  config: Config,
  files: readonly string[] | null = null,
  options: ExportOptions = {},
): Promise<ExportResult> {
  const format = normalizeExportFormat(options.format ?? DEFAULT_EXPORT_FORMAT);
  const mode = normalizeExportMode(options.mode ?? "expanded");
  const selected =
    files && files.length > 0
      ? selectDocumentPaths(config, files)
      : iterDocumentFiles(config);

  if (files && files.length > 1 && RAW_FORMATS.has(format)) {
    return {
      ok: false,
      output: "",
      error_message:
        "raw RDF export formats require a single FILE or whole-wiki export (omit FILE).",
    };
  }

  // Derived up front so the per-document `git log` calls run concurrently.
  const derived = await deriveMetadataAll(selected);
  const converted: { name: string; rdf: unknown }[] = [];
  for (const filePath of selected) {
    const data = documentDataFromPath(
      filePath,
      config.graph.content_predicate ?? undefined,
    );
    if (data === null) {
      if (files && files.length > 0) {
        return {
          ok: false,
          output: "",
          error_message: `No valid document metadata found in ${basename(
            filePath,
          )}`,
        };
      }
      continue;
    }
    try {
      converted.push({
        name: basename(filePath),
        rdf: await serializeDocument(
          data,
          filePath,
          config,
          format,
          mode,
          derived.get(filePath)!,
        ),
      });
    } catch (error) {
      if (error instanceof Error) {
        return { ok: false, output: "", error_message: error.message };
      }
      throw error;
    }
  }

  const payload: unknown =
    files && files.length > 0 && converted.length === 1
      ? converted[0]
      : converted;
  const output =
    RAW_FORMATS.has(format) && !Array.isArray(payload)
      ? typeof (payload as { rdf: unknown }).rdf === "string"
        ? (payload as { rdf: string }).rdf
        : JSON.stringify((payload as { rdf: unknown }).rdf, null, 2)
      : JSON.stringify(payload, null, 2);
  return { ok: true, output };
}

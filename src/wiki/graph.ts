/**
 * Wiki graph loading: frontmatter-to-triple conversion, blank nodes, and the
 * named-graph dataset.
 *
 * Port of `src/wiki/graph.py`. This is the module where frontmatter stops being
 * data and becomes RDF, so most of the rules here are about *identity* — what
 * a page's subject URI is, when a nested mapping becomes a blank node, and
 * which frontmatter key resolves to which predicate:
 *
 * - A page's subject is `@id`/`id` when present (with `prefix:name` CURIEs
 *   expanded against the configured namespaces), and otherwise
 *   `{base_iri}{route}` — with the file extension appended when
 *   `graph.include_file_extension` asks for it.
 * - A nested mapping becomes a blank node, or a URI reference when it carries
 *   `@id`, or a *typed* blank node when it carries `@type`.
 * - `resolve_predicate` resolves `prefix:local` first, then `wiki.*`, then the
 *   `@vocab` fallback — and returns nothing at all when `@vocab` is configured
 *   as empty, which is how a wiki opts out of unprefixed keys entirely.
 *
 * Three port-level differences are deliberate:
 *
 * - **The loaders are async.** rdflib parses synchronously; the port's N-Triples
 *   / N-Quads / RDF-XML parsers come from `@zazuko/env-node`, whose streams are
 *   async, and the disk cache in `graph_cache.ts` is already async. Awaiting a
 *   graph build is the same call shape, one `await` further out.
 * - **`applyInference` is imported lazily.** The Python module imports `infer`
 *   inside the function, which keeps owlrl out of commands that never load a
 *   graph; the port does the same for the baked OWL 2 RL ruleset, which is
 *   ~37 KB of text no `wiki --version` should pay for.
 * - **Two value shapes cannot be reproduced exactly**, both because JavaScript
 *   has fewer number types than Python (see `numericLiteral` and
 *   `temporalLiteral`): a YAML `30.0` arrives as `30`, and a YAML date arrives
 *   as a `Date` with no record of whether the source wrote a date or a
 *   date-time. Both need the document layer to record the lexical form, and are
 *   flagged where they happen rather than papered over.
 */

import * as sys from "./sys.ts";
import {
  IS_WINDOWS,
  isDirectory,
  isFile,
  pathExists,
  sortedTreePaths,
} from "./fspath.ts";
import { basename, extname, join, resolve } from "@std/path";
import { extract, LinkedMarkdownError } from "@wazootech/linked-markdown";
import type { NamedNode, Quad, Term } from "./rdf.ts";
import {
  blankNode,
  factory,
  literal,
  namedNode,
  parseRdf,
  parseTurtle,
  RDF_FIRST,
  RDF_NIL,
  RDF_REST,
  RDF_TYPE,
  RdfDataset,
  RdfGraph,
  termKey,
  XSD_BOOLEAN,
  XSD_DATE,
  XSD_DATETIME,
  XSD_DOUBLE,
  XSD_INTEGER,
} from "./rdf.ts";
import { WikiFloat, WikiTimestamp } from "./scalars.ts";
import { Config } from "./config.ts";
import { type Context, SH } from "./context.ts";

import { getLogger } from "./logging.ts";
import {
  type DataRecord,
  documentDataFromPath,
  isRecord,
  readTextTolerant,
} from "./parser.ts";
import { iterDocumentFiles, routeForDocumentFile } from "./paths.ts";
import { describeText, describeValue } from "./describe.ts";
import {
  DERIVED_PROPERTIES,
  type DerivedMetadata,
  derivedPredicate,
  deriveMetadataAll,
  isDateProperty,
} from "./derived.ts";
import {
  type GraphDescriptor,
  loadLockfile,
  type SourceConfig,
} from "./schemas/sources.ts";
import { quote } from "./urlquote.ts";

const logger = getLogger("wiki.graph");

/** `true` when a SPARQL query uses an explicit `GRAPH` clause. */
export function usesNamedGraphs(sparqlQuery: string): boolean {
  // The lookbehind is the point: `?graph`, `$graph`, `ex:GRAPH` and
  // `schema:GRAPHx` are all variable or IRI fragments, not the keyword.
  return /(?<![?$A-Za-z0-9_:-])GRAPH\s+/i.test(sparqlQuery);
}

/** Load the right RDF query target for plain or named-graph SPARQL. */
export async function loadQueryGraph(
  config: Config,
  sparqlQuery: string,
  options: QueryGraphOptions = {},
): Promise<RdfGraph | RdfDataset> {
  if (usesNamedGraphs(sparqlQuery)) return await loadDataset(config, options);
  return await loadGraph(config, options);
}

/** The base every graph URI is derived from. */
function graphBase(config: Config): string {
  const wiki = config.context.namespaces.get("wiki");
  return (wiki || config.base_iri).replace(/\/+$/, "");
}

/** Stable named graph URI for the root wiki corpus. */
export function rootGraphUri(config: Config): string {
  return `${graphBase(config)}/graphs/root`;
}

/** Stable named graph URI for an installed source. */
export function sourceGraphUri(config: Config, sourceName: string): string {
  // `quote(..., safe="")` escapes the `/` in a nested source name too, so a
  // source called `a/b` cannot forge a deeper graph path.
  return `${graphBase(config)}/graphs/source/${quote(sourceName, "")}`;
}

/**
 * Where an installed source's cache lives.
 *
 * Mirrors the path convention in `sources.ts`. The graph loader keeps this
 * small read-only helper local so describing graphs does not depend on the
 * source-management operations.
 */
function sourceCacheDir(config: Config, sourceName: string): string {
  return join(config.config_root, ".wiki", "sources", sourceName);
}

/**
 * A source's checked-out path, or a failure when it is missing.
 *
 * Ported from `sources.py::_source_resolved_path`, including the `RuntimeError`
 * that `graph_descriptors` swallows to skip a source whose cache is incomplete.
 */
function sourceResolvedPath(source: SourceConfig, repoDir: string): string {
  const base = source.path ? join(repoDir, source.path) : repoDir;
  if (!pathExists(base)) {
    throw new Error(
      `Source ${describeValue(source.name)}: path ${describeValue(
        source.path,
      )} does not exist`,
    );
  }
  return resolve(base);
}

/** Describe root and installed source graphs without mutating source state. */
export function graphDescriptors(config: Config): GraphDescriptor[] {
  const lockfile = loadLockfile(join(config.config_root, "wiki.lock"));
  const cacheRoot = join(config.config_root, ".wiki", "sources");
  if (
    lockfile.sources.size === 0 &&
    isDirectory(cacheRoot) &&
    [...sys.readDirSync(cacheRoot)].length > 0
  ) {
    logger.warning(
      `Source cache exists under ${cacheRoot} but wiki.lock has no sources; ` +
        `source graph provenance is unavailable.`,
    );
  }

  const sourcePaths = new Map<string, GraphDescriptor>();
  const directSourceNames = new Set(config.sources.map((item) => item.name));

  for (const [name, locked] of lockfile.sources) {
    let requiredBy = [...locked.required_by];
    if (requiredBy.length === 0 && directSourceNames.has(name)) {
      requiredBy = ["root"];
    }
    const repoDir = join(sourceCacheDir(config, name), "repo");
    if (!pathExists(repoDir)) continue;
    const source: SourceConfig = {
      name,
      type: "git",
      url: locked.url,
      ref: locked.ref,
      path: locked.path,
    };
    let localPath: string;
    try {
      localPath = sourceResolvedPath(source, repoDir);
    } catch {
      continue;
    }
    sourcePaths.set(resolve(localPath), {
      name,
      uri: sourceGraphUri(config, name),
      kind: "source",
      source_name: name,
      source_type: "git",
      url: locked.url,
      ref: locked.ref,
      resolved_ref: locked.resolved_ref,
      path: locked.path,
      local_path: localPath,
      required_by: requiredBy,
    });
  }

  const rootInputs: string[] = [];
  const sourceDescriptors: GraphDescriptor[] = [];
  for (const inputDir of config.wiki.input) {
    const descriptor = sourcePaths.get(resolve(inputDir));
    if (descriptor === undefined) {
      rootInputs.push(inputDir);
    } else if (!sourceDescriptors.some((item) => item.uri === descriptor.uri)) {
      sourceDescriptors.push(descriptor);
    }
  }

  const root: GraphDescriptor = {
    name: "root",
    uri: rootGraphUri(config),
    kind: "root",
    source_name: null,
    source_type: null,
    url: null,
    ref: null,
    resolved_ref: null,
    local_path: config.config_root,
    path:
      rootInputs.map((path) => config.relativeToRoot(path)).join(", ") || null,
    required_by: [],
  };
  return [root, ...sourceDescriptors];
}

/** Convert a string to kebab-case for URI segments. */
export function kebabCase(value: unknown): string {
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

/**
 * Expand a `prefix:local` reference, or `null` when the prefix is unknown.
 *
 * Splitting on the *first* colon is what `str.split(":", 1)` does, so a local
 * part containing colons (`ex:a:b`) survives intact.
 */
function expandCurie(value: string, context: Context): string | null {
  const index = value.indexOf(":");
  if (index < 0) return null;
  const namespace = context.namespaces.get(value.slice(0, index));
  if (namespace === undefined) return null;
  return `${namespace}${value.slice(index + 1)}`;
}

/**
 * Map a frontmatter key to an RDF predicate URI using managed namespaces.
 *
 * Resolution order: CURIE (`prefix:localName`) → `wiki.*` dotted keys → the
 * `@vocab` default. Nothing resolves to `null` unless `@vocab` is absent, which
 * is what makes `@vocab: null` a way to say "only prefixed keys count".
 */
export function resolvePredicate(
  key: string,
  context: Context,
): NamedNode | null {
  if (key.includes(":")) {
    const expanded = expandCurie(key, context);
    if (expanded !== null) return namedNode(expanded);
  }
  if (key.startsWith("wiki.")) {
    const wiki = context.namespaces.get("wiki");
    // Python reaches `context.namespaces["wiki"]` unguarded and raises a
    // `KeyError` when the context deletes the prefix; returning nothing is the
    // same answer the deletion was asking for.
    if (wiki !== undefined) return namedNode(`${wiki}${key.slice(5)}`);
  }
  if (context.vocab) return namedNode(`${context.vocab}${key}`);
  return null;
}

/**
 * Map a frontmatter type to an RDF type URI using managed namespaces.
 *
 * A non-string type (`type: 5`, a list item that is not a string) is taken as a
 * URI outright, which is `URIRef(str(t))`.
 */
export function resolveType(
  value: unknown,
  context: Context,
): NamedNode | null {
  if (typeof value === "string") {
    if (value.includes(":")) {
      const expanded = expandCurie(value, context);
      if (expanded !== null) return namedNode(expanded);
    }
    if (context.vocab) return namedNode(`${context.vocab}${value}`);
    return null;
  }
  return namedNode(describeText(value));
}

/** Python truthiness, which is not JavaScript truthiness for `[]` and `{}`. */
function isTruthy(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return false;
  if (value === 0 || value === "") return false;
  // A `WikiFloat` is a `Number` subclass, so `typeof` reports "object" and
  // `=== 0` never matches: unwrap it before the mapping branch, mirroring
  // Python's `bool(30.0)`. Without this, a `30.0` frontmatter field is
  // silently dropped from the graph.
  if (value instanceof WikiFloat) return value.valueOf() !== 0;
  if (Array.isArray(value)) return value.length > 0;
  if (isRecord(value)) return Object.keys(value).length > 0;
  return true;
}

/**
 * Whether a frontmatter value says anything. Only absence is dropped: `null`,
 * an empty list and an empty mapping. `0`, `0.0`, `false` and `""` are values
 * and become literals (wiki#374), unlike Python's `bool()`, which the retired
 * oracle used and which {@link isTruthy} still mirrors for structural keys.
 */
function isPresent(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  // A `WikiFloat` is a `Number` object with no own keys: it must be recognized
  // before the mapping branch reads it as an empty mapping.
  if (value instanceof WikiFloat) return true;
  if (Array.isArray(value)) return value.length > 0;
  if (isRecord(value)) return Object.keys(value).length > 0;
  return true;
}

/**
 * A numeric literal the way rdflib infers one from a Python number.
 *
 * JavaScript has a single number type, so a bare `30.0` arrives as the number
 * `30`; the parser marks such values as {@link WikiFloat} at the YAML layer,
 * and only that flag distinguishes `"30.0"^^xsd:double` from `"30"^^xsd:integer`.
 */
function numericLiteral(value: number | WikiFloat): ReturnType<typeof literal> {
  const num = value instanceof WikiFloat ? value.valueOf() : value;
  if (!(value instanceof WikiFloat) && Number.isInteger(num)) {
    return literal(String(num), { datatype: XSD_INTEGER });
  }
  // Python's `str` keeps the `.0` on an integral float and switches to exponent
  // form outside 1e-4..1e16; JavaScript's does neither.
  if (Math.abs(num) < 1e16 && num === Math.trunc(num)) {
    return literal(`${num}.0`, { datatype: XSD_DOUBLE });
  }
  return literal(String(num), { datatype: XSD_DOUBLE });
}

/**
 * A `datetime`/`date` literal, typed the way rdflib types one.
 *
 * The parser records the scalar's lexical form as a {@link WikiTimestamp}:
 * date-only values become `xsd:date` and zoned values keep rdflib's `+00:00`
 * spelling instead of `toISOString()`'s `Z`. A `Date` that did not come from
 * YAML has no lexical form to record and keeps the previous rendering.
 */
function temporalLiteral(value: Date): ReturnType<typeof literal> {
  if (value instanceof WikiTimestamp) {
    return literal(value.lexical, {
      datatype: value.dateOnly ? XSD_DATE : XSD_DATETIME,
    });
  }
  return literal(value.toISOString(), { datatype: XSD_DATETIME });
}

/**
 * SHACL parameters whose every value is a SHACL list rather than repeated
 * triples (SHACL §4.4.4, §4.6, §4.8.1, §4.8.3, §2.3.1.3). Repeating `sh:in`
 * asserts several values where the spec allows at most one, and a stringified
 * list is a one-member enum of its own text (wiki#305).
 */
const SHACL_LIST_PARAMETERS: ReadonlySet<string> = new Set(
  ["in", "languageIn", "ignoredProperties", "and", "or", "xone"].map(
    (local) => `${SH}${local}`,
  ),
);

/**
 * SHACL parameters whose value is a property path (SHACL §2.3.1). A list here
 * is a sequence path, which the spec requires to have at least two members, so
 * a one-member list collapses to its member: `sh:path: [schema:name]` stays the
 * predicate path `schema:name`.
 */
const SHACL_PATH_PARAMETERS: ReadonlySet<string> = new Set(
  [
    "path",
    "inversePath",
    "zeroOrMorePath",
    "oneOrMorePath",
    "zeroOrOnePath",
  ].map((local) => `${SH}${local}`),
);

/** `sh:alternativePath`: always a SHACL list, and each member is a path. */
const SHACL_ALTERNATIVE_PATH = `${SH}alternativePath`;

/** Add `value` as a property path: a list is a sequence path (SHACL §2.3.1.2). */
function addPath(
  pred: NamedNode,
  value: unknown,
  graph: RdfGraph,
  subject: Term,
  context: Context,
): void {
  if (!Array.isArray(value)) {
    addObject(pred, value, graph, subject, context);
    return;
  }
  const members = listMembers(value, pred);
  if (members.length === 0) {
    logger.warning(
      `Empty list for <${pred.value}> is not a SHACL path; skipped.`,
    );
  } else if (members.length === 1) {
    addPath(pred, members[0], graph, subject, context);
  } else {
    graph.add(subject, pred, rdfList(members, graph, context, true));
  }
}

/** A list's members without `null`s, warning that RDF has no null to keep. */
function listMembers(items: readonly unknown[], pred: NamedNode): unknown[] {
  const members = items.filter((item) => item !== null && item !== undefined);
  if (members.length !== items.length) {
    logger.warning(`Dropped null members from the list for <${pred.value}>.`);
  }
  return members;
}

/**
 * Build a SHACL list (`rdf:first`/`rdf:rest`, exactly one of each per cell)
 * and return its head. A list member that is itself a list becomes a nested
 * list, never repeated `rdf:first` triples; when `paths` is set, members are
 * property paths and follow {@link addPath}.
 */
function rdfList(
  members: readonly unknown[],
  graph: RdfGraph,
  context: Context,
  paths: boolean,
): Term {
  const first = namedNode(RDF_FIRST);
  let head: Term = namedNode(RDF_NIL);
  for (let index = members.length - 1; index >= 0; index--) {
    const cell = blankNode();
    const member = members[index];
    if (paths) {
      addPath(first, member, graph, cell, context);
    } else if (Array.isArray(member)) {
      const nested = listMembers(member, first);
      graph.add(cell, first, rdfList(nested, graph, context, false));
    } else {
      addObject(first, member, graph, cell, context);
    }
    graph.add(cell, namedNode(RDF_REST), head);
    head = cell;
  }
  return head;
}

/** Add a predicate-object pair, recursively handling nested structures. */
export function resolveObject(
  key: string,
  value: unknown,
  graph: RdfGraph,
  subject: Term,
  context: Context,
): void {
  const pred = resolvePredicate(key, context);
  if (pred === null) return;
  addObject(pred, value, graph, subject, context);
}

/** {@link resolveObject} once the key has resolved to a predicate. */
function addObject(
  pred: NamedNode,
  value: unknown,
  graph: RdfGraph,
  subject: Term,
  context: Context,
): void {
  // A list is one triple per item, at any depth: a list nested inside a list of
  // mappings must not fall through to the stringifying catch-all (wiki#305).
  // SHACL's list-valued parameters are the exception and become an RDF list.
  if (Array.isArray(value)) {
    if (SHACL_PATH_PARAMETERS.has(pred.value)) {
      addPath(pred, value, graph, subject, context);
    } else if (pred.value === SHACL_ALTERNATIVE_PATH) {
      const members = listMembers(value, pred);
      graph.add(subject, pred, rdfList(members, graph, context, true));
    } else if (SHACL_LIST_PARAMETERS.has(pred.value)) {
      const members = listMembers(value, pred);
      graph.add(subject, pred, rdfList(members, graph, context, false));
    } else {
      for (const item of value) addObject(pred, item, graph, subject, context);
    }
    return;
  }

  // A `Date` is an object in JavaScript but not a `dict` in Python, so it has to
  // be excluded from the mapping branch: otherwise `2026-05-30` becomes an
  // empty blank node and loses its datatype entirely.
  if (value instanceof Date) {
    graph.add(subject, pred, temporalLiteral(value));
    return;
  }

  // A `WikiFloat` is likewise an object (a `Number` subclass): unwrap it
  // before the mapping branch. Only the parser's float-lexical flag tells
  // `"30.0"^^xsd:double` apart from `"30"^^xsd:integer`.
  if (value instanceof WikiFloat) {
    graph.add(subject, pred, numericLiteral(value));
    return;
  }

  if (isRecord(value)) {
    if (isTruthy(value["@id"])) {
      let uri = String(value["@id"]);
      const expanded = uri.includes(":") ? expandCurie(uri, context) : null;
      if (expanded !== null) uri = expanded;
      graph.add(subject, pred, namedNode(uri));
    } else if ("@type" in value) {
      // A typed nested mapping is a *fresh* blank node, never a reuse of the
      // parent: sharing one is the wiki#144 collision between shape files.
      const blank = blankNode();
      graph.add(subject, pred, blank);
      const resolved = resolveType(value["@type"], context);
      if (resolved !== null) graph.add(blank, namedNode(RDF_TYPE), resolved);
      for (const [childKey, childValue] of Object.entries(value)) {
        if (childKey.startsWith("@")) continue;
        resolveObject(childKey, childValue, graph, blank, context);
      }
    } else {
      const blank = blankNode();
      graph.add(subject, pred, blank);
      for (const [childKey, childValue] of Object.entries(value)) {
        if (childKey.startsWith("@")) continue;
        resolveObject(childKey, childValue, graph, blank, context);
      }
    }
    return;
  }

  if (typeof value === "string") {
    if (value.startsWith("http")) {
      graph.add(subject, pred, namedNode(value));
    } else if (
      value.includes(":") &&
      !value.includes(" ") &&
      !value.includes("\n")
    ) {
      // A CURIE-ish string, but only a *known* prefix makes it a URI; anything
      // else stays a literal so `time: 9:30` does not invent a namespace.
      const expanded = expandCurie(value, context);
      if (expanded !== null) graph.add(subject, pred, namedNode(expanded));
      else graph.add(subject, pred, literal(value));
    } else {
      graph.add(subject, pred, literal(value));
    }
    return;
  }

  // Booleans before numbers: Python's `bool` is an `int` subclass, and
  // `isinstance(True, int)` is true, so the order in the oracle is load-bearing.
  if (typeof value === "boolean") {
    graph.add(
      subject,
      pred,
      literal(value ? "true" : "false", { datatype: XSD_BOOLEAN }),
    );
    return;
  }
  if (typeof value === "number") {
    graph.add(subject, pred, numericLiteral(value));
    return;
  }
  if (value !== null && value !== undefined) {
    graph.add(subject, pred, literal(describeText(value)));
  }
}

/** The context and content predicate a `Config` or bare `Context` implies. */
function rdfBinding(context: Context | Config): {
  context: Context;
  contentPredicate: string | null;
} {
  if (context instanceof Config) {
    return {
      context: context.context,
      contentPredicate: context.graph.content_predicate,
    };
  }
  return { context, contentPredicate: null };
}

/** Frontmatter `type` as a list, whatever shape it arrived in. */
function normalizeTypeList(raw: unknown): unknown[] {
  if (raw === null || raw === undefined) return [];
  if (Array.isArray(raw)) return [...raw];
  return [raw];
}

/** `true` for the SHACL shape types `append` must leave alone. */
function isShaclShapeDocument(types: readonly unknown[]): boolean {
  for (const item of types) {
    if (typeof item !== "string") continue;
    const normalized = item.trim();
    if (
      normalized === "sh:NodeShape" ||
      normalized === "sh:PropertyShape" ||
      normalized === "NodeShape" ||
      normalized === "PropertyShape"
    ) {
      return true;
    }
    const index = normalized.indexOf(":");
    if (index > 0 && normalized.slice(0, index) === "sh") {
      const local = normalized.slice(index + 1);
      if (local === "NodeShape" || local === "PropertyShape") return true;
    }
  }
  return false;
}

/**
 * Merge frontmatter types with `graph.implicit_types` per
 * `implicit_types_policy`.
 *
 * `fallback` (the default) only supplies a type to a page that declares none;
 * `append` unions them, in declaration order, deduped by *resolved URI* — which
 * is why two spellings of the same class (`schema:Person` and `Person` under a
 * schema.org vocab) collapse to the first one seen. Shape documents are exempt
 * from `append`: adding `TechArticle` to a `sh:NodeShape` would make every
 * shape validate as content.
 */
export function effectiveTypes(
  data: DataRecord,
  context: Context | Config,
): unknown[] {
  const declared = isTruthy(data["@type"]) ? data["@type"] : data["type"];
  const frontmatterTypes = normalizeTypeList(declared);

  let implicitTypes: readonly string[] = [];
  let policy = "fallback";
  if (context instanceof Config) {
    implicitTypes = context.graph.implicit_types;
    policy = context.graph.implicit_types_policy;
  }

  if (implicitTypes.length === 0) return frontmatterTypes;
  if (frontmatterTypes.length === 0) return [...implicitTypes];
  if (policy === "fallback") return frontmatterTypes;
  if (isShaclShapeDocument(frontmatterTypes)) return frontmatterTypes;

  const rdfContext = context instanceof Config ? context.context : context;
  const seen = new Set<string>();
  const merged: unknown[] = [];
  for (const item of [...frontmatterTypes, ...implicitTypes]) {
    const resolved = resolveType(item, rdfContext);
    if (resolved === null) continue;
    if (seen.has(resolved.value)) continue;
    seen.add(resolved.value);
    merged.push(item);
  }
  return merged;
}

/** Options for {@link frontmatterToGraph}, mirroring the oracle's keywords. */
export interface FrontmatterGraphOptions {
  /** The page's route, used to build a subject when frontmatter has no `@id`. */
  readonly fileId?: string | null;
  /** The markdown body to fold into the content predicate. */
  readonly body?: string | null;
  readonly includeFileExtension?: boolean;
  /** The document's extension, used when `includeFileExtension` is set. */
  readonly fileExt?: string;
  readonly contentPredicate?: string | null;
  /**
   * Metadata derived from the document (wiki#318): its H1 and Git dates. Each
   * value is added only when no frontmatter key already gives the subject that
   * predicate, so an explicit value always wins.
   */
  readonly derived?: DerivedMetadata | null;
}

/** documentIri resolves a page identifier using the graph compiler's defaults. */
export function documentIri(
  record: DataRecord,
  rdfContext: Context,
  options: FrontmatterGraphOptions,
): string | null {
  const includeFileExtension = options.includeFileExtension ?? false;
  const fileExt = options.fileExt ?? ".md";
  const fileId = options.fileId ?? null;
  let docId = isTruthy(record["@id"]) ? record["@id"] : record["id"];
  if (!isTruthy(docId)) {
    if (!isTruthy(fileId)) return null;
    docId = `${rdfContext.baseIri}${fileId}${
      includeFileExtension ? fileExt : ""
    }`;
  }

  let subjectIri = String(docId);
  if (subjectIri.includes(":")) {
    const expanded = expandCurie(subjectIri, rdfContext);
    if (expanded !== null) subjectIri = expanded;
  }
  return subjectIri;
}

/** Convert a parsed frontmatter mapping into an RDF graph. */
export function frontmatterToGraph(
  data: DataRecord | null | undefined,
  context: Context | Config,
  options: FrontmatterGraphOptions = {},
): RdfGraph {
  const binding = rdfBinding(context);
  const rdfContext = binding.context;
  const contentPredicate = options.contentPredicate ?? binding.contentPredicate;
  const body = options.body ?? null;

  const graph = new RdfGraph();
  rdfContext.bindNamespaces(graph);
  graph.vocab = rdfContext.vocab;

  const record: DataRecord = data ?? {};
  const types = effectiveTypes(record, context);
  if (!isTruthy(record) || types.length === 0) return graph;

  const subjectIri = documentIri(record, rdfContext, options);
  if (subjectIri === null) return graph;
  const subject = namedNode(subjectIri);

  for (const item of types) {
    const resolved = resolveType(item, rdfContext);
    if (resolved !== null) graph.add(subject, namedNode(RDF_TYPE), resolved);
  }

  const skipKeys = new Set(["id", "type", "@type"]);
  for (const [key, value] of Object.entries(record)) {
    if (key.startsWith("@") || skipKeys.has(key)) continue;
    if (isPresent(value)) resolveObject(key, value, graph, subject, rdfContext);
  }

  if (options.derived) {
    addDerived(graph, subject, options.derived, rdfContext);
  }

  if (isTruthy(body) && isTruthy(contentPredicate)) {
    resolveObject(contentPredicate!, body, graph, subject, rdfContext);
  }

  return graph;
}

/**
 * Fill the subject's derived properties that frontmatter left unset.
 *
 * "Unset" is decided on the graph, after every frontmatter key has resolved,
 * so any key that names the same predicate IRI counts as explicit: `headline`
 * under a schema.org `@vocab` and `schema:headline` both win.
 */
function addDerived(
  graph: RdfGraph,
  subject: NamedNode,
  derived: DerivedMetadata,
  context: Context,
): void {
  for (const property of DERIVED_PROPERTIES) {
    const value = derived[property];
    if (value === null) continue;
    const pred = namedNode(derivedPredicate(property, context));
    if (!graph.match(subject, pred, null).next().done) continue;
    graph.add(
      subject,
      pred,
      isDateProperty(property)
        ? literal(value, { datatype: XSD_DATETIME })
        : literal(value),
    );
  }
}

/**
 * Add quads into a container, applying the *container's* graph name.
 *
 * `RdfGraph.addAll` preserves each quad's own graph, which is right for a plain
 * graph and wrong here: a document parsed on its own carries the default graph,
 * but in a dataset it must land in that source's named graph. Python gets this
 * from rdflib's context-aware store (`dataset.graph(uri) += other`); the port
 * gets it by re-adding subject/predicate/object through `add`.
 */
function addQuads(target: RdfGraph, quads: Iterable<Quad>): void {
  for (const item of quads) {
    target.add(item.subject, item.predicate as NamedNode, item.object);
  }
}

/** A stable key that accounts for case-insensitive Windows filesystem paths. */
function pathKey(path: string): string {
  const value = path;
  return IS_WINDOWS ? value.toLowerCase() : value;
}

function scopeTurtleBlock(
  quads: readonly Quad[],
  filePath: string,
  blockIndex: number,
): Quad[] {
  const scope = [...new TextEncoder().encode(`${filePath}:${blockIndex}`)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const blankNodes = new Map<string, ReturnType<typeof blankNode>>();
  const scopeTerm = (term: Term): Term => {
    if (term.termType !== "BlankNode") return term;
    let scoped = blankNodes.get(term.value);
    if (scoped === undefined) {
      scoped = blankNode(`wiki_${scope}_${blankNodes.size}`);
      blankNodes.set(term.value, scoped);
    }
    return scoped;
  };

  return quads.map((item) =>
    factory.quad(
      scopeTerm(item.subject) as Quad["subject"],
      item.predicate,
      scopeTerm(item.object) as Quad["object"],
      item.graph,
    ),
  );
}

/** The bodies of a page's ` ```turtle ` blocks, in document order. */
function turtleBlocks(content: string): string[] {
  return [...content.matchAll(/```turtle\s*([\s\S]*?)```/g)].map((match) =>
    match[1]!.trim(),
  );
}

/** Add quads to every target graph. */
function addQuadsTo(targets: readonly RdfGraph[], quads: Iterable<Quad>): void {
  const items = [...quads];
  for (const target of targets) addQuads(target, items);
}

/**
 * Parse a supported wiki document into the target graphs: its owner graph,
 * and in a dataset its own document graph too (wiki#320).
 */
function processDocumentFile(
  targets: readonly RdfGraph[],
  filePath: string,
  config: Config,
  derived: DerivedMetadata | null,
): void {
  const data = documentDataFromPath(filePath);
  if (data !== null) {
    let body: string | null = null;
    if (
      extname(filePath).toLowerCase() === ".md" &&
      isTruthy(config.graph.content_predicate)
    ) {
      const content = readTextTolerant(filePath);
      try {
        body = extract<DataRecord>(content).body.trim();
      } catch (error) {
        if (!(error instanceof LinkedMarkdownError)) throw error;
      }
    }
    addQuadsTo(
      targets,
      frontmatterToGraph(data, config, {
        fileId: routeForDocumentFile(config, filePath),
        body,
        includeFileExtension: config.graph.include_file_extension,
        fileExt: extname(filePath).toLowerCase(),
        derived,
      }),
    );
  }

  if (extname(filePath).toLowerCase() !== ".md") return;

  const content = readTextTolerant(filePath);

  // ` ```turtle ` blocks are the escape hatch for hand-written RDF inside a
  // page, so a malformed one must not take the whole graph down with it.
  for (const [currentBlockIndex, text] of turtleBlocks(content).entries()) {
    try {
      addQuadsTo(
        targets,
        scopeTurtleBlock(parseTurtle(text), filePath, currentBlockIndex),
      );
    } catch (error) {
      logger.warning(
        `Failed to parse turtle block in ${basename(filePath)}: ${String(
          error,
        )}`,
      );
    }
  }
}

/** File extensions rdflib is asked to parse directly, as format names. */
const EXT_FORMAT_MAP: ReadonlyMap<string, string> = new Map([
  [".ttl", "turtle"],
  [".trig", "trig"],
  [".nt", "nt"],
  [".nq", "nquads"],
  [".rdf", "xml"],
  [".xml", "xml"],
  [".jsonld", "json-ld"],
]);

/**
 * Every document file, keyed by {@link pathKey}, with its derived metadata.
 *
 * Derived up front, not per file inside the walk, so the Git calls run
 * concurrently rather than one after another.
 */
async function documentMetadata(
  config: Config,
): Promise<Map<string, DerivedMetadata>> {
  const files = iterDocumentFiles(config);
  const derived = await deriveMetadataAll(files);
  return new Map(files.map((file) => [pathKey(file), derived.get(file)!]));
}

/**
 * Load every document and RDF file under one input directory.
 *
 * `documentGraph`, when given, names the extra graph each file's statements
 * also land in: the dataset's per-document provenance graphs (wiki#320).
 */
async function processInputDir(
  graph: RdfGraph,
  config: Config,
  inputDir: string,
  documentFiles: ReadonlyMap<string, DerivedMetadata>,
  documentGraph?: (filePath: string, isDocument: boolean) => RdfGraph,
): Promise<void> {
  if (!pathExists(inputDir)) return;
  for (const filePath of sortedTreePaths(inputDir)) {
    if (!isFile(filePath) || config.isExcluded(filePath)) continue;
    try {
      const derived = documentFiles.get(pathKey(filePath));
      if (derived !== undefined) {
        const targets =
          documentGraph === undefined
            ? [graph]
            : [graph, documentGraph(filePath, true)];
        processDocumentFile(targets, filePath, config, derived);
      } else {
        const format = EXT_FORMAT_MAP.get(extname(filePath).toLowerCase());
        if (format !== undefined) {
          const quads = await parseRdf(readTextTolerant(filePath), format);
          addQuadsTo(
            documentGraph === undefined
              ? [graph]
              : [graph, documentGraph(filePath, false)],
            quads,
          );
        }
      }
    } catch (error) {
      // A warning, not a failure: a wiki with one unparseable import is still a
      // wiki, and the oracle's contract is to load the rest of it.
      logger.warning(
        `Failed to process ${basename(filePath)}: ${String(error)}`,
      );
    }
  }
}

/**
 * One hand-written RDF source in the wiki: a page's ` ```turtle ` block, or an
 * RDF data file under `wiki.input` (`.ttl`, `.trig`, `.nt`, `.nq`, `.rdf`,
 * `.xml`, `.jsonld`).
 */
export interface RdfSource {
  readonly path: string;
  /** The page's route, for a block; `null` for a data file. */
  readonly route: string | null;
  /** The block's 1-based position in its page; `null` for a data file. */
  readonly block: number | null;
  /** The source's own triples, blank nodes as the parser labelled them. */
  readonly quads: readonly Quad[];
}

/**
 * Every RDF source the graph loads besides frontmatter, parsed on its own.
 *
 * A source that does not parse is skipped: loading the graph already warns
 * about it, and a linter has nothing to say about triples it cannot read.
 */
export async function rdfSources(config: Config): Promise<RdfSource[]> {
  const documentFiles = new Set(iterDocumentFiles(config).map(pathKey));
  const sources: RdfSource[] = [];
  for (const inputDir of config.wiki.input) {
    if (!pathExists(inputDir)) continue;
    for (const filePath of sortedTreePaths(inputDir)) {
      if (!isFile(filePath) || config.isExcluded(filePath)) continue;
      const extension = extname(filePath).toLowerCase();
      try {
        if (documentFiles.has(pathKey(filePath))) {
          if (extension !== ".md") continue;
          const route = routeForDocumentFile(config, filePath);
          const blocks = turtleBlocks(readTextTolerant(filePath));
          for (const [index, text] of blocks.entries()) {
            try {
              sources.push({
                path: filePath,
                route,
                block: index + 1,
                quads: parseTurtle(text),
              });
            } catch {
              // Reported by the graph loader.
            }
          }
          continue;
        }
        const format = EXT_FORMAT_MAP.get(extension);
        if (format === undefined) continue;
        sources.push({
          path: filePath,
          route: null,
          block: null,
          quads: await parseRdf(readTextTolerant(filePath), format),
        });
      } catch {
        // Reported by the graph loader.
      }
    }
  }
  return sources;
}

/** Load asserted triples from all wiki sources without inference. */
async function buildGraphFromWiki(config: Config): Promise<RdfGraph> {
  const graph = new RdfGraph();
  config.bindNamespaces(graph);
  graph.vocab = config.context.vocab;

  const documentFiles = await documentMetadata(config);
  for (const inputDir of config.wiki.input) {
    await processInputDir(graph, config, inputDir, documentFiles);
  }

  return graph;
}

/** Shared cache controls for {@link loadGraph} and {@link loadDataset}. */
export interface LoadOptions {
  readonly infer?: boolean;
  readonly useCache?: boolean;
  readonly reload?: boolean;
  readonly diskCache?: boolean;
}

/** Cache controls {@link loadQueryGraph} accepts, which excludes `useCache`. */
export interface QueryGraphOptions {
  readonly infer?: boolean;
  readonly reload?: boolean;
  readonly diskCache?: boolean;
}

/**
 * Load wiki sources into a read-only Dataset with stable named graphs.
 *
 * The dataset uses `defaultUnion`, so unscoped SPARQL preserves the umbrella /
 * union behaviour while `GRAPH` clauses can inspect source boundaries.
 */
export async function loadDataset(
  config: Config,
  options: LoadOptions = {},
): Promise<RdfDataset> {
  const infer = options.infer ?? true;
  const useCache = options.useCache ?? true;
  const reload = options.reload ?? false;
  const diskCache = options.diskCache ?? false;

  const {
    clearDiskDataset,
    clearProcessDataset,
    getDiskDataset,
    getProcessDataset,
    setDiskDataset,
    setProcessDataset,
  } = await import("./graph_cache.ts");

  if (reload) {
    clearProcessDataset(config, infer);
    if (diskCache) clearDiskDataset(config, infer);
  } else if (useCache) {
    const cached = getProcessDataset(config, infer);
    if (cached !== null) return cached;
    if (diskCache) {
      const cachedDisk = await getDiskDataset(config, infer);
      if (cachedDisk !== null) {
        setProcessDataset(config, infer, cachedDisk);
        return cachedDisk;
      }
    }
  }

  const dataset = new RdfDataset({ defaultUnion: true });
  config.bindNamespaces(dataset);
  dataset.vocab = config.context.vocab;
  const documentFiles = await documentMetadata(config);
  const descriptors = graphDescriptors(config);
  const sourceByPath = new Map<string, GraphDescriptor>();
  for (const descriptor of descriptors) {
    if (descriptor.kind !== "source" || descriptor.local_path === null) {
      continue;
    }
    sourceByPath.set(resolve(descriptor.local_path), descriptor);
  }
  const rootDescriptor = descriptors[0]!;

  for (const inputDir of config.wiki.input) {
    const descriptor = sourceByPath.get(resolve(inputDir)) ?? rootDescriptor;
    const graph = dataset.graph(descriptor.uri);
    config.bindNamespaces(graph);
    graph.vocab = config.context.vocab;
    await processInputDir(graph, config, inputDir, documentFiles);
  }

  if (infer) {
    const { applyInference } = await import("./infer.ts");
    // Python iterates `dataset.graphs()`, which includes the (empty) default
    // graph; the port has no default graph to expand, so only named graphs.
    for (const graph of dataset.graphs()) applyInference(graph, config);
  }

  if (useCache) setProcessDataset(config, infer, dataset);
  if (diskCache) setDiskDataset(config, infer, dataset);

  return dataset;
}

/**
 * Load wiki sources into a Graph, reusing the in-process cache when possible.
 *
 * Multiple calls in the same process (many SPARQL blocks, query + render, SHACL
 * checks, serve requests) share one graph build unless `reload` is set.
 */
export async function loadGraph(
  config: Config,
  options: LoadOptions = {},
): Promise<RdfGraph> {
  const infer = options.infer ?? true;
  const useCache = options.useCache ?? true;
  const reload = options.reload ?? false;
  const diskCache = options.diskCache ?? false;

  const {
    clearDiskGraph,
    clearProcessGraph,
    getDiskGraph,
    getProcessGraph,
    setDiskGraph,
    setProcessGraph,
  } = await import("./graph_cache.ts");

  if (reload) {
    clearProcessGraph(config, infer);
    if (diskCache) clearDiskGraph(config, infer);
  } else if (useCache) {
    const cached = getProcessGraph(config, infer);
    if (cached !== null) return cached;
    if (diskCache) {
      const cachedDisk = await getDiskGraph(config, infer);
      if (cachedDisk !== null) {
        setProcessGraph(config, infer, cachedDisk);
        return cachedDisk;
      }
    }
  }

  const graph = await buildGraphFromWiki(config);
  if (infer) {
    const { applyInference } = await import("./infer.ts");
    applyInference(graph, config);
  }

  if (useCache) setProcessGraph(config, infer, graph);
  if (diskCache) setDiskGraph(config, infer, graph);

  return graph;
}

/** Basic statistics about a loaded graph, in the oracle's key order. */
export function graphStats(graph: RdfGraph | RdfDataset): {
  triples: number;
  subjects: number;
  predicates: number;
  objects: number;
} {
  const quads = [...graph];
  const subjects = new Set<string>();
  const predicates = new Set<string>();
  const objects = new Set<string>();
  for (const item of quads) {
    subjects.add(termKey(item.subject));
    predicates.add(termKey(item.predicate));
    objects.add(termKey(item.object));
  }
  return {
    triples: quads.length,
    subjects: subjects.size,
    predicates: predicates.size,
    objects: objects.size,
  };
}

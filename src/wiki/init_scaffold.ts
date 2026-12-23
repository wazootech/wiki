import { addAgents, existingAgents, writeNewFile } from "./init_agents.ts";
import { cliConsole as console } from "./cli_flags.ts";
import * as sys from "./sys.ts";
import { dirname, join, resolve } from "@std/path";
import { isDirectory, isSymlink, pathExists } from "./fspath.ts";
import { errorText, ValueError } from "./errors.ts";
import type { ScaffoldResult } from "./schemas/reports.ts";
import {
  DEFAULT_WIKI_BASE,
  LEGACY_LINK_STYLE_MAP,
  LINK_STYLES,
  normalizeBaseIri,
} from "./schemas/wiki_config.ts";

export interface InitOptions {
  readonly graph_context_wiki: string;
  readonly site_base_url?: string | null;
  readonly site_url_style?: string | null;
  readonly site_layout?: string | null;
  readonly graph_content_predicate?: string | null;
  readonly link_style?: string | null;
  readonly wiki_inputs?: readonly string[] | null;
  readonly graph_base_iri?: string | null;
  readonly graph_implicit_types?: readonly string[] | null;
  readonly graph_implicit_types_policy?: string | null;
  readonly graph_include_file_extension?: boolean | null;
  readonly template?: string | null;
}

export interface ResolveInitOptions {
  readonly repo?: string | null;
  readonly graph_context_wiki?: string | null;
  readonly site_base_url?: string | null;
  readonly site_url_style?: string | null;
  readonly site_layout?: string | null;
  readonly graph_content_predicate?: string | null;
  readonly link_style?: string | null;
  readonly cwd: string;
  readonly init_git?: boolean;
  readonly prompt_context_wiki?: (defaultValue: string) => string;
  readonly wiki_inputs?: readonly string[] | null;
  readonly graph_base_iri?: string | null;
  readonly graph_implicit_types?: readonly string[] | null;
  readonly graph_implicit_types_policy?: string | null;
  readonly graph_include_file_extension?: boolean | null;
}

export const INIT_OPTIONS_TO_CONFIG_PATH = {
  graph_context_wiki: ["graph", "context", "wiki"],
  site_base_url: ["site", "base_url"],
  site_url_style: ["site", "url_style"],
  site_layout: ["site", "layout"],
  graph_content_predicate: ["graph", "content_predicate"],
  link_style: ["link", "style"],
  wiki_inputs: ["wiki", "input"],
  graph_base_iri: ["graph", "base_iri"],
  graph_implicit_types: ["graph", "implicit_types"],
  graph_implicit_types_policy: ["graph", "implicit_types_policy"],
  graph_include_file_extension: ["graph", "include_file_extension"],
} as const;

export interface ScaffoldSettings {
  /** Set to false to skip AGENTS.md. */
  readonly agents?: boolean;
  readonly dryRun?: boolean;
  readonly init_git?: boolean;
  readonly git_runner?: (cwd: string) => { code: number; stderr: string };
}

const DEFAULT_BASE_URL = "/wiki";
const DEFAULT_URL_STYLE = "dir";
const GITIGNORE_TEMPLATE =
  "# Source cache (fetched repos)\n.wiki/\n\n# Build output\n_site/\n";
const README_TEMPLATE = [
  "# My Wiki",
  "",
  "A semantic markdown knowledge base powered by the Wiki CLI.",
  "",
  "## Wiki layout",
  "",
  "- `wiki.yml` (or `wiki.toml`) — Wiki configuration, namespace prefixes, and `fmt` defaults.",
  "- `wiki/` — Empty directory for markdown pages with semantic frontmatter.",
  "",
  "## Commands",
  "",
  "- **Check** (integrity: SHACL, JSON Schema, route safety, layout frontmatter):",
  "  ```bash",
  "  wiki check",
  "  ```",
  "- **Lint** (conventions: broken links, filename pattern, heading style):",
  "  ```bash",
  "  wiki lint",
  "  ```",
  "- **Preview** (starts a local dev server with auto-reload):",
  "  ```bash",
  "  wiki serve --watch",
  "  ```",
  "- **Build** (compiles to static HTML site):",
  "  ```bash",
  "  wiki build",
  "  ```",
  "",
].join("\n");
const CONFIG_FILENAMES = [
  "wiki.yml",
  "wiki.yaml",
  "wiki.json",
  "wiki.toml",
] as const;
const URL_STYLES = new Set(["dir", "file"]);
const IMPLICIT_TYPES_POLICIES = new Set(["fallback", "append"]);
const decoder = new TextDecoder();

/**
 * Normalize a `--link-style` override, translating the legacy spellings.
 *
 * Mirrors `coerceLinkStyle` in `schemas/wiki_config.ts`; both read the same
 * exported `LINK_STYLES` / `LEGACY_LINK_STYLE_MAP` so a new spelling or style
 * only has to be taught once. The warning is keyed on `link_style` here and
 * `link.style` in the schema, because the two report against different inputs.
 */
function normalizeInitLinkStyle(
  value: string | null | undefined,
): string | null {
  if (value === null || value === undefined) return null;
  const normalized = value.trim().toLowerCase();
  const legacy = LEGACY_LINK_STYLE_MAP[normalized];
  if (legacy !== undefined) {
    console.warn(
      `link_style: '${normalized}' is deprecated, use '${legacy}' instead (edit config file link.style and re-run)`,
    );
    return legacy;
  }
  if (!LINK_STYLES.has(normalized)) {
    throw new ValueError(
      `expected standard or wikilink, got ${JSON.stringify(value)}`,
    );
  }
  return normalized;
}

/** Validate a `--site-url-style` override. */
function normalizeInitUrlStyle(value: string | null | undefined): string {
  const normalized = (value || DEFAULT_URL_STYLE).trim().toLowerCase();
  if (!URL_STYLES.has(normalized)) {
    throw new ValueError(`Invalid site_url_style: ${JSON.stringify(value)}`);
  }
  return normalized;
}

export function normalizeBaseUrl(value: string): string {
  let text = String(value).trim();
  if (!text.startsWith("/")) text = `/${text}`;
  if (text !== "/" && text.endsWith("/")) text = text.replace(/\/+$/, "");
  return text;
}

export function parseGithubRepo(value: string): [string, string] {
  const text = value.trim();
  const patterns = [
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i,
    /^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/i,
    /^([^/]+)\/([^/]+?)(?:\.git)?\/?$/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) return [match[1]!, match[2]!];
  }
  throw new ValueError(
    `Invalid GitHub repo: ${JSON.stringify(
      value,
    )} (expected owner/repo, https://github.com/owner/repo, or git@github.com:owner/repo.git)`,
  );
}

export function inferGithubPagesUrls(
  owner: string,
  repo: string,
): [string, string] {
  return [
    normalizeBaseIri(`https://${owner}.github.io/${repo}`),
    normalizeBaseUrl(`/${repo}`),
  ];
}

function runGit(
  args: string[],
  cwd: string,
): { code: number; stdout: string; stderr: string } {
  const output = new sys.Command("git", {
    args,
    cwd,
    stdout: "piped",
    stderr: "piped",
  }).outputSync();
  return {
    code: output.code,
    stdout: decoder.decode(output.stdout),
    stderr: decoder.decode(output.stderr),
  };
}

export function detectOriginRepo(cwd: string): string | null {
  const root = cwd;
  if (!pathExists(join(root, ".git"))) return null;
  let output: ReturnType<typeof runGit>;
  try {
    output = runGit(["remote", "get-url", "origin"], root);
  } catch {
    return null;
  }
  const remote = output.stdout.trim();
  if (output.code !== 0 || remote === "") return null;
  try {
    return parseGithubRepo(remote).join("/");
  } catch {
    return null;
  }
}

function normalizeInitOptionStyles(options: InitOptions): InitOptions {
  const siteUrlStyle = normalizeInitUrlStyle(options.site_url_style);
  const linkStyle = normalizeInitLinkStyle(options.link_style);

  let implicitTypesPolicy = options.graph_implicit_types_policy ?? null;
  if (implicitTypesPolicy !== null) {
    implicitTypesPolicy = implicitTypesPolicy.trim().toLowerCase();
    if (!IMPLICIT_TYPES_POLICIES.has(implicitTypesPolicy)) {
      throw new ValueError(
        `expected fallback or append, got ${JSON.stringify(
          options.graph_implicit_types_policy,
        )}`,
      );
    }
  }

  return {
    ...options,
    site_url_style: siteUrlStyle,
    ...(linkStyle !== null ? { link_style: linkStyle } : {}),
    ...(implicitTypesPolicy !== null
      ? { graph_implicit_types_policy: implicitTypesPolicy }
      : {}),
  };
}

export function resolveInitOptions(options: ResolveInitOptions): InitOptions {
  const cwd = options.cwd;
  let repo = options.repo ?? null;
  if (
    repo === null &&
    (options.init_git === true || pathExists(join(cwd, ".git")))
  ) {
    repo = detectOriginRepo(cwd);
  }

  let inferredContextWiki: string | null = null;
  let inferredBaseUrl: string | null = null;
  if ((options.graph_context_wiki ?? null) === null && repo !== null) {
    const [owner, repoName] = parseGithubRepo(repo);
    [inferredContextWiki, inferredBaseUrl] = inferGithubPagesUrls(
      owner,
      repoName,
    );
  }

  const contextWiki =
    options.graph_context_wiki ||
    inferredContextWiki ||
    options.prompt_context_wiki?.(DEFAULT_WIKI_BASE) ||
    DEFAULT_WIKI_BASE;
  const siteBaseUrl =
    options.site_base_url || inferredBaseUrl || DEFAULT_BASE_URL;
  const siteUrlStyle = normalizeInitUrlStyle(options.site_url_style);
  const linkStyle = normalizeInitLinkStyle(options.link_style);

  let implicitTypesPolicy = options.graph_implicit_types_policy ?? null;
  if (implicitTypesPolicy !== null) {
    implicitTypesPolicy = implicitTypesPolicy.trim().toLowerCase();
    if (!IMPLICIT_TYPES_POLICIES.has(implicitTypesPolicy)) {
      throw new ValueError(
        `expected fallback or append, got ${JSON.stringify(
          options.graph_implicit_types_policy,
        )}`,
      );
    }
  }

  return {
    graph_context_wiki: normalizeBaseIri(contextWiki),
    site_base_url: normalizeBaseUrl(siteBaseUrl),
    site_url_style: siteUrlStyle,
    ...(options.site_layout != null
      ? { site_layout: options.site_layout }
      : {}),
    ...(options.graph_content_predicate != null
      ? { graph_content_predicate: options.graph_content_predicate }
      : {}),
    ...(linkStyle !== null ? { link_style: linkStyle } : {}),
    ...(options.wiki_inputs != null
      ? { wiki_inputs: [...options.wiki_inputs] }
      : {}),
    ...(options.graph_base_iri != null
      ? { graph_base_iri: options.graph_base_iri }
      : {}),
    ...(options.graph_implicit_types != null
      ? { graph_implicit_types: [...options.graph_implicit_types] }
      : {}),
    ...(implicitTypesPolicy !== null
      ? { graph_implicit_types_policy: implicitTypesPolicy }
      : {}),
    ...(options.graph_include_file_extension != null
      ? { graph_include_file_extension: options.graph_include_file_extension }
      : {}),
  };
}

function setPath(
  target: Record<string, unknown>,
  path: readonly string[],
  value: unknown,
): void {
  let current = target;
  for (const part of path.slice(0, -1)) {
    const child = current[part];
    if (
      child === undefined ||
      child === null ||
      Array.isArray(child) ||
      typeof child !== "object"
    ) {
      current[part] = {};
    }
    current = current[part] as Record<string, unknown>;
  }
  current[path[path.length - 1]!] = value;
}

export function mapInitOptionsToConfig(
  options: InitOptions,
): Record<string, unknown> {
  const config: Record<string, unknown> = {};
  for (const [field, path] of Object.entries(INIT_OPTIONS_TO_CONFIG_PATH)) {
    const value = options[field as keyof typeof INIT_OPTIONS_TO_CONFIG_PATH];
    if (value === undefined || value === null) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    setPath(config, path, Array.isArray(value) ? [...value] : value);
  }
  return config;
}

function yamlString(value: string): string {
  return JSON.stringify(value);
}

export function renderWikiYaml(options: InitOptions): string {
  options = normalizeInitOptionStyles(options);
  const baseUrl = options.site_base_url ?? DEFAULT_BASE_URL;
  const urlStyle = options.site_url_style ?? DEFAULT_URL_STYLE;
  const lines = [
    "",
    "# Wiki paths, assets, and filename policy (wiki check / wiki lint).",
    "wiki:",
    "  # Markdown and data directories to index (relative to this file).",
    "  input:",
  ];
  const inputs = options.wiki_inputs?.length ? options.wiki_inputs : ["wiki"];
  for (const input of inputs) lines.push(`    - ${yamlString(input)}`);
  lines.push(
    "  # Static files for custom CSS, logos, favicons (copied on wiki build).",
    '  # Defaults to ["assets"] when that directory exists; uncomment to list more.',
    "  # assets:",
    "  #   - assets",
    "  # Full-filename regex for markdown files (lint.filename_pattern severity).",
    '  filename_pattern: "[A-Za-z0-9_()-]+\\\\.md"',
    "  # Glob patterns skipped when indexing (POSIX paths relative to config root).",
    "  # exclude:",
    "  #   - assets/private/**",
    "",
    "# RDF document URIs, prefixes, and graph build settings.",
    "graph:",
  );
  if (options.graph_content_predicate) {
    lines.push(
      "  # Predicate for full-text body literals in SPARQL (for example schema:articleBody).",
      `  content_predicate: ${yamlString(options.graph_content_predicate)}`,
    );
  } else lines.push("  # content_predicate: schema:articleBody");

  if (options.graph_include_file_extension != null) {
    lines.push(
      `  include_file_extension: ${
        options.graph_include_file_extension ? "true" : "false"
      }`,
    );
  } else lines.push("  # include_file_extension: false");

  if (options.graph_implicit_types?.length) {
    lines.push("  implicit_types:");
    for (const type of options.graph_implicit_types) {
      lines.push(`    - ${yamlString(type)}`);
    }
  } else lines.push("  # implicit_types: [schema:TechArticle]");

  if (options.graph_implicit_types_policy) {
    lines.push(
      `  implicit_types_policy: ${yamlString(
        options.graph_implicit_types_policy,
      )}`,
    );
  } else lines.push("  # implicit_types_policy: fallback");

  if (options.graph_base_iri) {
    lines.push(`  base_iri: ${yamlString(options.graph_base_iri)}`);
  } else {
    lines.push(
      "  # base_iri: https://example.org/docs/  # optional override; defaults to context.wiki",
    );
  }

  lines.push(
    "  # CURIE prefix map for frontmatter.",
    "  context:",
    '    "@vocab": https://schema.org/',
    "    schema: https://schema.org/",
    `    wiki: ${yamlString(options.graph_context_wiki)}`,
    "    wazoo: https://schema.wazoo.dev/",
    "    foaf: http://xmlns.com/foaf/0.1/",
    "    dc: http://purl.org/dc/elements/1.1/",
    "    dcterms: http://purl.org/dc/terms/",
    "    sh: http://www.w3.org/ns/shacl#",
    "    xsd: http://www.w3.org/2001/XMLSchema#",
    "",
    "# Page layout and URL routing.",
    "site:",
  );
  if (options.site_layout) {
    lines.push(`  layout: ${yamlString(options.site_layout)}`);
  } else {
    lines.push(
      "  # layout: custom.html  # layout unset → packaged minimal index layout (see Wiki Configuration → Page layout).",
    );
  }
  lines.push(
    "  # URL prefix for built and served pages.",
    `  base_url: ${baseUrl === "" ? '""' : yamlString(baseUrl)}`,
    "  # dir → slug/index.html; file → slug.html",
    `  url_style: ${yamlString(urlStyle)}`,
    "",
    "# wiki link command output format and rename repair map.",
    "link:",
    "  # standard page links or wikilinks (wiki link --apply).",
    `  style: ${yamlString(options.link_style ?? "standard")}`,
    "  # renames:",
    "  #   Old_Page_Name: New_Page_Name",
    "",
    "# Integrity severities (wiki check): SHACL, JSON Schema, routes, layout files.",
    "check:",
    "  # Error when wazoo:layout points at a missing .html file.",
    "  missing_layout_file: error",
    "  # Error when frontmatter fails JSON Schema validation.",
    "  frontmatter_schema: error",
    "  # Error when wazoo:jsonSchema cannot be loaded (local or remote).",
    "  missing_schema_ref: error",
    "",
    "# Convention severities (wiki lint): links, filenames, headings.",
    "lint:",
    "  # Wikilinks, markdown links, fragments, assets, wiki: CURIEs.",
    "  broken_links: warning",
    "  # Wiki filename_pattern regex (see wiki.filename_pattern).",
    "  filename_pattern: warning",
    "  # Wikilinks in body when link.style is standard.",
    "  link_style: warning",
    "",
    "# External data sources (git repos with wiki pages / RDF data to merge).",
    "# Run 'wiki install' to fetch and lock declared sources.",
    "# sources:",
    "#   - name: shared-taxonomy",
    "#     type: git",
    "#     url: https://github.com/example/taxonomy.wiki.git",
    "#     ref: v1.2.0",
    "",
    "# Optional SPARQL HTTP endpoint on wiki serve (opt-in).",
    "# sparql_service:",
    "#   enabled: false",
    "#   path: /api/sparql",
    "",
    "# Markdown formatting options (wiki fmt) use dprint plugin settings.",
    "fmt:",
    "  textWrap: never",
    "  lineWidth: 80",
    "  newLineKind: lf",
  );
  return `${lines.join("\n")}\n`;
}

function conflict(root: string): string | null {
  if (CONFIG_FILENAMES.some((name) => pathExists(join(root, name)))) {
    return "wiki.yml/wiki.yaml/wiki.json/wiki.toml already exists. Use a new directory or remove the config file.";
  }
  if (pathExists(join(root, "README.md"))) {
    return "README.md already exists. Use a new directory or remove README.md.";
  }
  const wikiDir = join(root, "wiki");
  if (!pathExists(wikiDir)) return null;
  if (!isDirectory(wikiDir)) {
    return "wiki/ exists and is not a directory. Use a new directory or remove wiki/.";
  }
  if (sys.readDirSync(wikiDir).next().done === false) {
    return "wiki/ is not empty. Use a new directory or clear wiki/ before init.";
  }
  return null;
}

function ensureDirectory(path: string, created: string[]): void {
  const missing: string[] = [];
  let current = path;
  while (!pathExists(current)) {
    missing.push(current);
    const parent = dirname(current);
    if (parent === current) {
      throw new Error(`Cannot find an existing parent for ${path}`);
    }
    current = parent;
  }
  if (!isDirectory(current)) {
    throw new Error(`${current} exists and is not a directory`);
  }
  for (const directory of missing.reverse()) {
    try {
      sys.mkdirSync(directory);
      created.push(directory);
    } catch (error) {
      if (!isDirectory(directory)) throw error;
    }
  }
}

function removeIfPresent(path: string, recursive = false): string | null {
  try {
    sys.removeSync(path, { recursive });
    return null;
  } catch (error) {
    if (sys.isNotFound(error)) return null;
    return `${path}: ${errorText(error)}`;
  }
}

function rollback(paths: readonly string[]): string[] {
  const errors: string[] = [];
  for (const path of [...paths].reverse()) {
    const error = removeIfPresent(path);
    if (error !== null) errors.push(error);
  }
  return errors;
}

function defaultGitRunner(cwd: string): { code: number; stderr: string } {
  const result = runGit(["init"], cwd);
  return { code: result.code, stderr: result.stderr };
}

export function scaffoldWiki(
  targetDirectory: string,
  initOptions: InitOptions,
  settings: ScaffoldSettings = {},
): ScaffoldResult {
  const root = resolve(targetDirectory);
  const created: string[] = [];
  let gitDirectory: string | null = null;
  let gitExisted = false;
  const failure = (errorMessage: string): ScaffoldResult => {
    const rollbackErrors: string[] = [];
    if (gitDirectory !== null && !gitExisted && pathExists(gitDirectory)) {
      const gitRollbackError = removeIfPresent(gitDirectory, true);
      if (gitRollbackError !== null) rollbackErrors.push(gitRollbackError);
    }
    rollbackErrors.push(...rollback(created));
    if (rollbackErrors.length > 0) {
      errorMessage += `; rollback incomplete: ${rollbackErrors.join("; ")}`;
    }
    return {
      ok: false,
      written_paths: [],
      message: "",
      error_message: errorMessage,
    };
  };

  try {
    if (pathExists(root) && !isDirectory(root)) {
      return {
        ok: false,
        written_paths: [],
        message: "",
        error_message: `${root} exists and is not a directory.`,
      };
    }
    const initialConflict = pathExists(root) ? conflict(root) : null;
    if (initialConflict !== null) {
      return {
        ok: false,
        written_paths: [],
        message: "",
        error_message: initialConflict,
      };
    }

    if (settings.dryRun) {
      const paths = ["README.md", "wiki", "wiki.yml"];
      if (!pathExists(join(root, ".gitignore"))) paths.unshift(".gitignore");
      if (settings.init_git && !pathExists(join(root, ".git")))
        paths.push(".git");
      if (settings.agents !== false && !existingAgents(root))
        paths.push("AGENTS.md");
      return {
        ok: true,
        written_paths: [],
        planned_paths: paths.map((path) => join(root, path)),
        message: `Would create ${paths.join(", ")}.`,
      };
    }
    ensureDirectory(root, created);
    const afterCreateConflict = conflict(root);
    if (afterCreateConflict !== null) return failure(afterCreateConflict);

    const writtenPaths: string[] = [];
    const gitignorePath = join(root, ".gitignore");
    if (!pathExists(gitignorePath)) {
      writeNewFile(gitignorePath, GITIGNORE_TEMPLATE, created);
      writtenPaths.push(gitignorePath);
    }

    const readmePath = join(root, "README.md");
    writeNewFile(readmePath, README_TEMPLATE, created);
    writtenPaths.push(readmePath);

    const wikiDirectory = join(root, "wiki");
    if (!pathExists(wikiDirectory)) {
      sys.mkdirSync(wikiDirectory);
      created.push(wikiDirectory);
    }
    writtenPaths.push(wikiDirectory);

    const configPath = join(root, "wiki.yml");
    writeNewFile(configPath, renderWikiYaml(initOptions), created);
    writtenPaths.push(configPath);
    const suggestion =
      settings.agents === false
        ? ""
        : addAgents(
            root,
            created,
            writtenPaths,
            initOptions.wiki_inputs?.length
              ? initOptions.wiki_inputs
              : ["wiki/"],
          );

    if (settings.init_git === true) {
      gitDirectory = join(root, ".git");
      gitExisted = pathExists(gitDirectory);
      let result: { code: number; stderr: string };
      try {
        result = (settings.git_runner ?? defaultGitRunner)(root);
      } catch (error) {
        if (sys.isNotFound(error)) {
          return failure(
            "git was requested with --git, but no git executable was found on PATH.",
          );
        }
        return failure(`git init failed: ${errorText(error)}`);
      }
      if (result.code !== 0) {
        const stderr = result.stderr.trim() || "unknown git init error";
        return failure(`git init failed: ${stderr}`);
      }
    }

    let message =
      "Initialized wiki config, README.md, and an empty wiki/ directory.";
    if (settings.init_git === true) message += " Ran git init.";
    return {
      ok: true,
      config_path: configPath,
      written_paths: writtenPaths,
      message: message + suggestion,
    };
  } catch (error) {
    return failure(`Failed to scaffold wiki: ${errorText(error)}`);
  }
}

export interface TemplateCloneResult {
  readonly code: number;
  readonly stderr: string;
}

export interface TemplateDependencies {
  /** Set to false to skip AGENTS.md. */
  readonly agents?: boolean;
  readonly dryRun?: boolean;
  readonly cloneRepository?: (destination: string) => TemplateCloneResult;
}

interface TemplateEntry {
  readonly source: string;
  readonly path: readonly string[];
  readonly directory: boolean;
}

const WIKI_TEMPLATES_REPO = "https://github.com/wazootech/wiki-templates.git";
const WIKI_TEMPLATES_DIR = "templates";
const TEMPLATE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function cloneTemplateRepository(destination: string): TemplateCloneResult {
  try {
    const result = new sys.Command("git", {
      args: [
        "clone",
        "--depth",
        "1",
        "--branch",
        "main",
        WIKI_TEMPLATES_REPO,
        destination,
      ],
      stdout: "null",
      stderr: "piped",
    }).outputSync();
    return { code: result.code, stderr: decoder.decode(result.stderr) };
  } catch (error) {
    return {
      code: 1,
      stderr: errorText(error),
    };
  }
}

function templateEntries(
  directory: string,
  parent: readonly string[] = [],
  topLevel = true,
  result: TemplateEntry[] = [],
): TemplateEntry[] {
  for (const entry of sys.readDirSync(directory)) {
    if (topLevel && entry.name.startsWith(".") && entry.name !== ".gitignore") {
      continue;
    }
    const source = join(directory, entry.name);
    if (entry.isSymlink) {
      throw new Error(
        `Template entry '${[...parent, entry.name].join(
          "/",
        )}' is a symlink and cannot be copied safely.`,
      );
    }
    const path = [...parent, entry.name];
    if (entry.isDirectory) {
      result.push({ source, path, directory: true });
      templateEntries(source, path, false, result);
    } else if (entry.isFile) {
      result.push({ source, path, directory: false });
    }
  }
  return result;
}

function copyTemplateFile(
  source: string,
  destination: string,
  created: string[],
): void {
  const bytes = sys.readFileSync(source);
  const file = sys.openSync(destination, {
    write: true,
    createNew: true,
  });
  created.push(destination);
  try {
    let offset = 0;
    while (offset < bytes.length) {
      const written = file.writeSync(bytes.subarray(offset));
      if (written === 0) {
        throw new Error(`Could not finish writing ${destination}`);
      }
      offset += written;
    }
  } finally {
    file.close();
  }
  const mode = sys.statSync(source).mode;
  if (mode !== null) sys.chmodSync(destination, mode & 0o777);
}

function removeTemplateDirectory(path: string): void {
  try {
    sys.removeSync(path, { recursive: true });
  } catch (firstError) {
    const makeWritable = (entry: string): void => {
      if (isSymlink(entry)) return;
      if (isDirectory(entry)) {
        for (const child of sys.readDirSync(entry)) {
          makeWritable(join(entry, child.name));
        }
      }
      const mode = sys.statSync(entry).mode;
      if (mode !== null) sys.chmodSync(entry, mode | 0o200);
    };
    try {
      makeWritable(path);
      sys.removeSync(path, { recursive: true });
    } catch {
      throw firstError;
    }
  }
}

function templateFailure(
  errorMessage: string,
  created: readonly string[] = [],
): ScaffoldResult {
  const rollbackErrors = rollback(created);
  if (rollbackErrors.length > 0) {
    errorMessage += `; rollback incomplete: ${rollbackErrors.join("; ")}`;
  }
  return {
    ok: false,
    written_paths: [],
    message: "",
    error_message: errorMessage,
  };
}

function resolveTemplateDir(
  cloneDir: string,
  templateName: string,
): string | null {
  for (const candidate of [
    join(cloneDir, WIKI_TEMPLATES_DIR, templateName),
    join(cloneDir, templateName),
  ]) {
    if (isDirectory(candidate) && !isSymlink(candidate)) return candidate;
  }
  return null;
}

function availableTemplateNames(cloneDir: string): string[] {
  const templatesDir = join(cloneDir, WIKI_TEMPLATES_DIR);
  const listingDir =
    isDirectory(templatesDir) && !isSymlink(templatesDir)
      ? templatesDir
      : cloneDir;
  return [...sys.readDirSync(listingDir)]
    .filter((entry) => entry.isDirectory && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .filter((name) => name !== WIKI_TEMPLATES_DIR)
    .sort();
}

export function fetchTemplate(
  targetDirectory: string,
  templateName: string,
  dependencies: TemplateDependencies = {},
): ScaffoldResult {
  if (!TEMPLATE_NAME_PATTERN.test(templateName)) {
    return templateFailure(`Invalid template name '${templateName}'.`);
  }

  const root = resolve(targetDirectory);
  if (pathExists(root) && !isDirectory(root)) {
    return templateFailure(`${root} exists and is not a directory.`);
  }
  const existingConflict = conflict(root);
  if (existingConflict !== null) return templateFailure(existingConflict);

  if (dependencies.dryRun) {
    const writesAgents = dependencies.agents !== false && !existingAgents(root);
    return {
      ok: true,
      written_paths: [],
      message:
        `Would initialize from template ${templateName} in ${root}` +
        (writesAgents ? ", including AGENTS.md." : "."),
    };
  }
  const tempRoot = sys.makeTempDirSync({ prefix: "wiki-template-" });
  const cloneDir = join(tempRoot, "wiki-templates");
  const created: string[] = [];
  try {
    const clone = (dependencies.cloneRepository ?? cloneTemplateRepository)(
      cloneDir,
    );
    if (clone.code !== 0) {
      const details = clone.stderr.trim();
      return templateFailure(
        details
          ? `Failed to clone ${WIKI_TEMPLATES_REPO}: ${details}`
          : `Failed to clone ${WIKI_TEMPLATES_REPO}.`,
      );
    }
    const templateDir = resolveTemplateDir(cloneDir, templateName);
    if (templateDir === null) {
      const available = availableTemplateNames(cloneDir);
      return templateFailure(
        `Template '${templateName}' not found in wiki-templates. Available: ${available.join(
          ", ",
        )}`,
      );
    }

    const skipAgents = dependencies.agents === false || existingAgents(root);
    const entries = templateEntries(templateDir).filter(
      (entry) => !skipAgents || entry.path[0] !== "AGENTS.md",
    );
    if (entries.length === 0) {
      return templateFailure(`Template '${templateName}' is empty.`);
    }
    for (const entry of entries) {
      const destination = join(root, ...entry.path);
      if (pathExists(destination)) {
        return templateFailure(
          `Template path '${destination}' already exists. Use a new directory or remove the conflicting path.`,
        );
      }
    }

    ensureDirectory(root, created);
    const written: string[] = [];
    for (const entry of entries) {
      const destination = join(root, ...entry.path);
      if (entry.directory) {
        sys.mkdirSync(destination);
        created.push(destination);
      } else {
        copyTemplateFile(entry.source, destination, created);
        written.push(destination);
      }
    }
    const suggestion =
      dependencies.agents === false ? "" : addAgents(root, created, written);
    return {
      ok: true,
      written_paths: written,
      message:
        `Initialized wiki from template '${templateName}' (wazootech/wiki-templates).` +
        suggestion,
    };
  } catch (error) {
    return templateFailure(
      `Failed to initialize from template '${templateName}': ${errorText(
        error,
      )}`,
      created,
    );
  } finally {
    try {
      removeTemplateDirectory(tempRoot);
    } catch (error) {
      console.error(
        `Warning: could not remove template checkout ${tempRoot}: ${errorText(
          error,
        )}`,
      );
    }
  }
}

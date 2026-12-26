import { dirname, join, relative, resolve, isAbsolute } from "@std/path";
import { parse } from "@std/yaml";
import type { Config } from "./config.ts";
import { errorText } from "./errors.ts";
import { isFile, readText, relativeWithin } from "./fspath.ts";
import {
  iterDocumentFiles,
  routeForDocumentFile,
  RULE_FILENAMES,
} from "./paths.ts";
import { layerRules, RuleLoosened, type Rule } from "./rule_layers.ts";
import { ruleShapes } from "./rule_shapes.ts";
import { isMapping } from "./schemas/model.ts";
import { AuditReport, type Issue } from "./schemas/reports.ts";
import { checkShaclFile } from "./shacl.ts";

/** Scope is the rules in force for one folder, and their compiled shapes. */
interface Scope {
  rules: ReadonlyMap<string, Rule>;
  graph: ReturnType<typeof ruleShapes>;
}

/** ruleFile finds the folder's own rules, and refuses to choose between two. */
function ruleFile(config: Config, folder: string): string | undefined {
  const files = RULE_FILENAMES.map((name) => join(folder, name)).filter(
    (file) => isFile(file) && !config.isExcluded(file),
  );
  if (files.length > 1)
    throw new Error(
      folder + " has both " + RULE_FILENAMES.join(" and ") + ". Keep one.",
    );
  return files[0];
}

function scopes(config: Config) {
  const root = resolve(config.config_root);
  function compile(
    parent: ReadonlyMap<string, Rule>,
    raw: unknown,
    folder: string,
  ): Scope {
    const rules = layerRules(parent, raw, folder, root);
    return { rules, graph: ruleShapes(rules, config) };
  }
  const base = compile(
    new Map(),
    config.rules === undefined ? {} : config.rules,
    root,
  );
  const cache = new Map<string, Scope>([[root, base]]);
  function lookup(folder: string): Scope {
    const known = cache.get(folder);
    if (known) return known;
    const rel = relative(root, folder);
    // Installed sources carry their own full configs, which are not our layers.
    if (/^\.wiki(?:[\\/]|$)/.test(rel)) return base;
    if (isAbsolute(rel) || /^\.\.(?:[\\/]|$)/.test(rel)) {
      const outside = ruleFile(config, folder);
      if (outside) throw new Error(outside + " is outside the wiki root");
      return base;
    }
    const parent = lookup(dirname(folder));
    const file = ruleFile(config, folder);
    let current = parent;
    if (file) {
      relativeWithin(file, root);
      try {
        const data = parse(readText(file));
        if (
          !isMapping(data) ||
          !Object.hasOwn(data, "rules") ||
          Object.keys(data).length !== 1
        )
          throw new Error(
            "Expected only rules. If this is another wiki's config, add it to wiki.exclude",
          );
        current = compile(parent.rules, data.rules, folder);
      } catch (error) {
        if (error instanceof Error) error.message = file + ": " + error.message;
        throw error;
      }
    }
    cache.set(folder, current);
    return current;
  }
  return lookup;
}

/** pageIssues checks one page. A page that cannot be read does not stop the rest. */
async function pageIssues(
  config: Config,
  path: string,
  graph: Scope["graph"],
): Promise<Issue[]> {
  try {
    const route = routeForDocumentFile(config, path);
    const result = await checkShaclFile(path, config, graph);
    return (result?.results ?? []).map((detail) => ({
      code: "shacl_violation",
      severity:
        detail.shaclSeverity === "http://www.w3.org/ns/shacl#Warning"
          ? "warning"
          : "error",
      path,
      route,
      message: detail.message,
      results: [detail],
    }));
  } catch (error) {
    return [
      {
        code: "shacl_system_error",
        severity: "error",
        path,
        message: "Rules not checked for " + path + ": " + errorText(error),
      },
    ];
  }
}

/** checkRuleLayers validates each selected page against its inherited property rules. */
export async function checkRuleLayers(
  config: Config,
  files: readonly string[] | null,
  filter: ReadonlySet<string> | null,
): Promise<AuditReport> {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  try {
    const lookup = scopes(config);
    const documents =
      files ??
      iterDocumentFiles(config, (file) => {
        if (!filter) lookup(dirname(resolve(file)));
      });
    for (const path of documents) {
      if (filter && !filter.has(routeForDocumentFile(config, path))) continue;
      const scope = lookup(dirname(resolve(path)));
      if (!scope.rules.size) continue;
      for (const issue of await pageIssues(config, path, scope.graph))
        (issue.severity === "warning" ? warnings : errors).push(issue);
    }
  } catch (error) {
    errors.push({
      code: error instanceof RuleLoosened ? "rule_loosened" : "rule_invalid",
      severity: "error",
      message: error instanceof Error ? error.message : String(error),
    });
  }
  return new AuditReport({ ok: !errors.length, errors, warnings });
}

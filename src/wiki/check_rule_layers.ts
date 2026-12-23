import { dirname, join, relative, resolve, isAbsolute } from "@std/path";
import { parse } from "@std/yaml";
import type { Config } from "./config.ts";
import { isFile, readText, relativeWithin } from "./fspath.ts";
import { iterDocumentFiles, routeForDocumentFile } from "./paths.ts";
import { layerRules, RuleLoosened, type Rule } from "./rule_layers.ts";
import { ruleShapes } from "./rule_shapes.ts";
import { isMapping } from "./schemas/model.ts";
import { AuditReport, type Issue } from "./schemas/reports.ts";
import { checkShaclFile } from "./shacl.ts";

function scopes(config: Config) {
  const root = resolve(config.config_root);
  function compile(
    parent: ReadonlyMap<string, Rule>,
    raw: unknown,
    folder: string,
  ) {
    const rules = layerRules(parent, raw, folder, root);
    return { rules, graph: ruleShapes(rules, config) };
  }
  type Scope = ReturnType<typeof compile>;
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
    if (isAbsolute(rel) || /^\.\.(?:[\\/]|$)/.test(rel)) return base;
    const parent = lookup(dirname(folder));
    const file = join(folder, "wiki.yml");
    let current = parent;
    if (isFile(file) && !config.isExcluded(file)) {
      relativeWithin(file, root);
      const data = parse(readText(file));
      if (
        !isMapping(data) ||
        !Object.hasOwn(data, "rules") ||
        Object.keys(data).length !== 1
      )
        throw new Error(file + " must contain only rules");
      try {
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
      const route = routeForDocumentFile(config, path);

      const result = await checkShaclFile(path, config, scope.graph);
      for (const detail of result?.results ?? []) {
        const warning =
          detail.shaclSeverity === "http://www.w3.org/ns/shacl#Warning";
        (warning ? warnings : errors).push({
          code: "shacl_violation",
          severity: warning ? "warning" : "error",
          path,
          route,
          message: detail.message,
          results: [detail],
        });
      }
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

import { dirname, resolve } from "@std/path";
import type { Config } from "./config.ts";
import { type DerivedMetadata, deriveMetadataAll } from "./derived.ts";
import { errorText } from "./errors.ts";
import { iterDocumentFiles, routeForDocumentFile } from "./paths.ts";
import { type Rule, RuleLoosened } from "./rule_tighten.ts";
import { scopes, type Scope } from "./rule_scopes.ts";
import { ruleIri } from "./rule_shapes.ts";
import {
  AuditReport,
  type CheckResult,
  type Issue,
} from "./schemas/reports.ts";
import { documentGraph } from "./shacl.ts";

/** explain says which rule failed, on what value, and what would pass. */
function explain(rules: ReadonlyMap<string, Rule>, detail: CheckResult) {
  const iri = detail.sourceShapes?.[0]?.iri;
  for (const [name, rule] of rules) {
    if (ruleIri(name) !== iri) continue;
    if (
      detail.sourceConstraintComponent?.endsWith("#MinCountConstraintComponent")
    )
      return `rule ${name} needs at least ${rule.minCount} of ${rule.path}`;
    const value =
      typeof detail.value === "string" ? `"${detail.value}"` : "a nested value";
    return `rule ${name} does not allow ${value} for ${rule.path}. Allowed: ${rule.in?.join(", ")}`;
  }
  return detail.message;
}

/** pageIssues checks one page. A page that cannot be read does not stop the rest. */
async function pageIssues(
  config: Config,
  path: string,
  scope: Scope,
  derived: DerivedMetadata | undefined,
): Promise<Issue[]> {
  const page = () => config.relativeToRoot(path);
  try {
    const route = routeForDocumentFile(config, path);
    const graph = await documentGraph(path, config, derived);
    if (graph === null) return [];
    const { results } = await scope.validate(graph);
    return results.map((detail) => {
      const message = explain(scope.rules, detail);
      return {
        code: "shacl_violation",
        severity:
          detail.shaclSeverity === "http://www.w3.org/ns/shacl#Warning"
            ? "warning"
            : "error",
        path,
        route,
        message: `In ${page()}: ${message}`,
        results: [{ ...detail, message }],
      };
    });
  } catch (error) {
    return [
      {
        code: "shacl_system_error",
        severity: "error",
        path,
        message: `Rules not checked for ${page()}: ${errorText(error)}`,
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
  const pages = new Map<string, Scope>();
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
      if (scope.rules.size) pages.set(path, scope);
    }
  } catch (error) {
    pages.clear();
    errors.push({
      code: error instanceof RuleLoosened ? "rule_loosened" : "rule_invalid",
      severity: "error",
      message: error instanceof Error ? error.message : String(error),
    });
  }
  // One pass for all pages: page by page, each would ask Git for HEAD again.
  const derived = await deriveMetadataAll([...pages.keys()]);
  for (const [path, scope] of pages)
    for (const issue of await pageIssues(
      config,
      path,
      scope,
      derived.get(path),
    ))
      (issue.severity === "warning" ? warnings : errors).push(issue);
  return new AuditReport({ ok: !errors.length, errors, warnings });
}

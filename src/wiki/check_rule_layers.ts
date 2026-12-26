import { dirname, resolve } from "@std/path";
import type { Config } from "./config.ts";
import { errorText } from "./errors.ts";
import { iterDocumentFiles, routeForDocumentFile } from "./paths.ts";
import { RuleLoosened } from "./rule_layers.ts";
import { scopes, type Scope } from "./rule_scopes.ts";
import { AuditReport, type Issue } from "./schemas/reports.ts";
import { checkShaclFile } from "./shacl.ts";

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

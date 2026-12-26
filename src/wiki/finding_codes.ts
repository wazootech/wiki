import type { AuditReport, Issue, IssueSeverity } from "./schemas/reports.ts";
import type { CheckConfig, LintConfig } from "./schemas/rules.ts";

type Builtin =
  | keyof Omit<CheckConfig, "remote_schema_refs" | "remote_schema_hosts">
  | keyof LintConfig
  | "route_safety"
  | "output_collision"
  | "missing_metadata"
  | "shacl_skipped"
  | "rule_loosened"
  | "rule_invalid"
  | "shacl_system_error";

// These suffixes are public identifiers. Never renumber or reuse one.
const suffixes = {
  route_safety: "01",
  output_collision: "02",
  missing_metadata: "03",
  missing_layout_file: "04",
  missing_schema_ref: "05",
  frontmatter_schema: "06",
  shape_definition: "07",
  shape_unused: "08",
  shacl_skipped: "09",
  shacl_system_error: "10",
  broken_links: "11",
  filename_pattern: "12",
  headings: "13",
  heading_levels: "14",
  duplicate_headings: "15",
  thematic_breaks: "16",
  link_style: "17",
  redundant_frontmatter: "18",
  rule_loosened: "19",
  rule_invalid: "20",
} satisfies Record<Builtin, string>;

/** findingCode identifies a built-in rule at its effective severity. User shapes use their IRIs. */
export function findingCode(
  rule: string,
  severity: IssueSeverity,
): string | null {
  if (!Object.hasOwn(suffixes, rule)) return null;
  return (severity === "error" ? "E1" : "W2") + suffixes[rule as Builtin];
}

/** findingText preserves the original message for findings without a built-in code. */
export function findingText(issue: Issue, severity: IssueSeverity): string {
  const code = findingCode(issue.code, severity);
  return code ? `[${code}] ${issue.message}` : issue.message;
}

/** codedReport adds each finding's code to a report that is printed as JSON. */
export function codedReport(report: AuditReport) {
  const coded = (severity: IssueSeverity) => (issue: Issue) => ({
    ...issue,
    findingCode: findingCode(issue.code, severity),
  });
  return {
    ok: report.ok,
    errors: report.errors.map(coded("error")),
    warnings: report.warnings.map(coded("warning")),
  };
}

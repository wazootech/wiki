import process from "node:process";

// The source gives Stryker about 23,000 changes to try, and each one runs a whole test
// command. So this covers the code where a wrong result does most harm, split into
// areas that each run only the tests that cover them. mutation.yml runs one job per
// area. Left out: the command line (cli.ts), wiki.ts, the schemas, building and styling
// a site, sources, formatting, `wiki init` and `wiki upgrade`.
const areas = {
  // Who may read a private site.
  auth: { mutate: ["auth/**/*.ts"], tests: ["auth_"] },
  // Changes to people's files.
  edit: { mutate: ["edit.ts"], tests: ["edit_"] },
  "edit-steps": { mutate: ["edit_ops.ts"], tests: ["edit_"] },
  fix: {
    mutate: ["batch.ts", "fix.ts", "link_fix.ts"],
    tests: [
      "audit_test",
      "cli_test",
      "derived_metadata",
      "edit_graph_verbs",
      "link_engine",
    ],
  },
  derived: { mutate: ["derived.ts"], tests: ["derived_metadata"] },
  // Whether a page is valid.
  validate: {
    mutate: [
      "audit.ts",
      "check_report.ts",
      "frontmatter_schema.ts",
      "json_schema.ts",
      "shacl.ts",
    ],
    tests: [
      "audit_",
      "check_report",
      "frontmatter_schema",
      "json_schema",
      "shacl",
    ],
  },
  "shape-lint": { mutate: ["shape_lint.ts"], tests: ["audit_", "shape_lint"] },
  // The data that queries, exports and other tools read.
  graph: {
    mutate: [
      "context.ts",
      "document.ts",
      "export.ts",
      "graph.ts",
      "graph_cache.ts",
      "infer.ts",
      "parser.ts",
      "rdf.ts",
      "scalars.ts",
    ],
    tests: [
      "context",
      "document",
      "export_test",
      "format_test",
      "graph_",
      "infer",
      "parser",
      "rdf_",
      "shacl",
    ],
  },
  // What other programs can read and change.
  serve: {
    mutate: ["mcp.ts", "sparql_service.ts", "site/server.ts"],
    tests: ["mcp", "site_server", "sparql_service"],
  },
  // Which pages links point to, and which pages a public site shows.
  pages: {
    mutate: [
      "fnmatch.ts",
      "fspath.ts",
      "headings.ts",
      "links.ts",
      "paths.ts",
      "wiki_links.ts",
      "site/public.ts",
      "site/publish.ts",
    ],
    tests: [
      "config",
      "fnmatch",
      "fspath",
      "headings",
      "links_",
      "paths",
      "public_build",
      "site_build",
      "wiki_links",
    ],
  },
};

const area = areas[process.env.MUTATION_AREA];
if (!area) {
  throw new Error(
    `Set MUTATION_AREA to one of: ${Object.keys(areas).join(", ")}`,
  );
}

const tests = area.tests.map((name) => `tests/${name}`).join(" ");
export default {
  testRunner: "command",
  commandRunner: { command: `bun test --bail --timeout 120000 ${tests}` },
  coverageAnalysis: "off",
  // Bun ignores types, and the edit this would make breaks on the HTML in docs/.
  disableTypeChecks: false,
  mutate: area.mutate.map((files) => `src/wiki/${files}`),
  concurrency: 4,
  // Stryker times the tests alone, then runs four at once, which is slower. With the
  // usual limit (1.5 times), tests that were only slow counted as caught.
  timeoutFactor: 5,
  reporters: ["clear-text", "html", "json"],
  thresholds: { break: null },
};

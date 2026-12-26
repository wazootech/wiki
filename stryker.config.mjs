import process from "node:process";

// The tests that cover each source file in src/wiki/. Each change runs them all, so a
// file that isn't listed, which gets every test, takes much longer.
const suites = [
  [["rule_tighten.ts", "rule_layers.ts", "rule_shapes.ts", "rule_scopes.ts", "check_rule_layers.ts"], ["rule_layers_test", "rule_files_test"]],
  [["impact.ts"], ["impact_test"]],
  [["export_formats.ts"], ["export_test", "export_cli_test"]],
  [["auth/"], ["auth_"]],
  [["edit.ts", "edit_ops.ts"], ["edit_"]],
  [
    ["batch.ts", "fix.ts", "link_fix.ts"],
    [
      "audit_test",
      "cli_test",
      "derived_metadata",
      "edit_graph_verbs",
      "link_engine",
    ],
  ],
  [["derived.ts"], ["derived_metadata"]],
  [
    [
      "audit.ts",
      "check_report.ts",
      "frontmatter_schema.ts",
      "json_schema.ts",
      "shacl.ts",
    ],
    ["audit_", "check_report", "frontmatter_schema", "json_schema", "shacl"],
  ],
  [["shape_lint.ts"], ["audit_", "shape_lint"]],
  [
    [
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
    [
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
  ],
  [
    ["mcp.ts", "sparql_service.ts", "site/server.ts"],
    ["mcp", "site_server", "sparql_service"],
  ],
  [
    [
      "fnmatch.ts",
      "fspath.ts",
      "headings.ts",
      "links.ts",
      "paths.ts",
      "wiki_links.ts",
      "site/public.ts",
    ],
    [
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
  ],
];

// These delete whole folders. A changed copy can delete the wrong one, and the tests run
// on your own machine.
const deletes =
  /\*|\/(init_scaffold|sources|sys|wiki|site\/output_dir|site\/publish|site\/theme_build)\.ts|^(?!src\/)/;

const at = process.argv.findIndex((arg) => arg === "--mutate" || arg === "-m");
if (at === -1) {
  throw new Error("Name the files: bun run mutation --mutate <path>");
}
const files = process.argv[at + 1].split(",");
const unsafe = files.find((file) => deletes.test(file));
if (unsafe) {
  throw new Error(
    `${unsafe}: name files in src/ one by one, and none that deletes folders`,
  );
}
const tests = files.flatMap(
  (file) =>
    suites.find(([sources]) =>
      sources.some((source) => file.startsWith(`src/wiki/${source}`)),
    )?.[1] ?? [""],
);

export default {
  testRunner: "command",
  commandRunner: {
    command: `bun test --bail --timeout 120000 ${tests.map((name) => `tests/${name}`).join(" ")}`,
  },
  coverageAnalysis: "off",
  // Bun ignores types, and the edit this would make breaks on the HTML in docs/.
  disableTypeChecks: false,
  concurrency: 2,
  // Two test runs go at once, which is slower than the one Stryker times first. With
  // the usual limit (1.5 times), tests that were only slow counted as caught.
  timeoutFactor: 5,
  reporters: ["clear-text", "html"],
  thresholds: { break: null },
};

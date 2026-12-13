import * as sys from "../src/wiki/sys.ts";
import { test } from "node:test";
import { join } from "@std/path";
import { assertEquals, assertStringIncludes, assertThrows } from "@std/assert";

import {
  EXPORT_FORMATS,
  normalizeExportFormat,
  normalizeExportMode,
} from "../src/wiki/export.ts";
import { ValueError } from "../src/wiki/errors.ts";
import { Wiki } from "../src/wiki/wiki.ts";

function setup() {
  const root = sys.makeTempDirSync({ prefix: "wiki-export-" });
  const wiki = join(root, "wiki");
  sys.mkdirSync(wiki);
  sys.writeTextFileSync(
    join(root, "wiki.yaml"),
    'wiki:\n  input: [wiki]\ngraph:\n  context:\n    "@vocab": https://schema.org/\n    schema: https://schema.org/\n    wiki: https://wiki.example.org/\n',
  );
  const ada = join(wiki, "Ada.md");
  sys.writeTextFileSync(
    ada,
    "---\nid: wiki:Ada\ntype: schema:Person\nname: Ada\n---\n# Ada\n",
  );
  const bob = join(wiki, "Bob.md");
  sys.writeTextFileSync(
    bob,
    "---\nid: wiki:Bob\ntype: schema:Person\nname: Bob\n---\n# Bob\n",
  );
  return { root, ada, bob, wiki: Wiki.load(root) };
}

function cleanup(root: string): void {
  sys.removeSync(root, { recursive: true });
}

test("export uses json as the sole canonical frontmatter format", () => {
  assertEquals(
    EXPORT_FORMATS.filter((name) =>
      ["dict", "json", "application/json"].includes(name),
    ),
    ["json"],
  );
  for (const name of ["json", " application/JSON ", "dict"]) {
    assertEquals(normalizeExportFormat(name), "json");
  }
  assertEquals(normalizeExportFormat("application/ld+json"), "json-ld");
});

test("export normalizes format aliases and defaults unknown API modes to expanded", () => {
  assertEquals(normalizeExportFormat("TURTLE"), "turtle");
  assertEquals(normalizeExportFormat("application/rdf+xml"), "xml");
  assertEquals(normalizeExportFormat("rdf+xml"), "xml");
  assertEquals(normalizeExportFormat("rdf/xml"), "xml");
  assertEquals(normalizeExportFormat("text/n3"), "n3");
  assertEquals(normalizeExportMode("COMPACTED"), "compacted");
  assertEquals(normalizeExportMode("unknown"), "expanded");
});

test("export rejects format names inherited from Object.prototype", () => {
  // The alias table is keyed by a raw user-supplied string. With a normal
  // object literal, `constructor` and `toString` resolved to inherited members
  // and were reported as if they were valid formats.
  for (const name of ["constructor", "toString", "valueOf", "hasOwnProperty"]) {
    assertThrows(
      () => normalizeExportFormat(name),
      ValueError,
      "Invalid export format",
    );
  }
});

test("export does not treat SPARQL results XML as RDF/XML", () => {
  // A SPARQL result set is not an RDF graph. Aliasing this to `xml` routed the
  // request to the RDF/XML serializer, whose writer is deferred, so the caller
  // was told RDF/XML was unavailable rather than that the format was unknown.
  assertThrows(
    () => normalizeExportFormat("application/sparql-results+xml"),
    ValueError,
    "Invalid export format",
  );
  // The genuine RDF/XML media type still resolves, and reaching the serializer
  // is what raises the deferred-writer error -- not alias resolution.
  assertEquals(normalizeExportFormat("application/rdf+xml"), "xml");
});

test("export emits per-document JSON records and expanded JSON-LD", async () => {
  const { root, ada, wiki } = setup();
  try {
    const all = await wiki.export();
    assertEquals(all.ok, true);
    const payload = JSON.parse(all.output) as {
      name: string;
      rdf: Record<string, unknown>;
    }[];
    assertEquals(payload.length, 2);
    assertEquals(payload[0]!.name, "Ada.md");
    assertEquals(payload[0]!.rdf.name, "Ada");

    const expanded = await wiki.export([ada], { format: "json-ld" });
    assertEquals(expanded.ok, true);
    const single = JSON.parse(expanded.output) as {
      name: string;
      rdf: Record<string, unknown>[];
    };
    assertEquals(single.name, "Ada.md");
    assertStringIncludes(JSON.stringify(single.rdf), "https://schema.org/name");
  } finally {
    cleanup(root);
  }
});

test("export compacts JSON-LD and serializes RDF with configured prefixes", async () => {
  const { root, ada, wiki } = setup();
  try {
    const compacted = await wiki.export([ada], {
      format: "json-ld",
      mode: "compacted",
    });
    assertEquals(compacted.ok, true);
    const jsonld = JSON.parse(compacted.output) as {
      rdf: Record<string, unknown>;
    };
    assertEquals(jsonld.rdf["@context"] !== undefined, true);
    assertStringIncludes(JSON.stringify(jsonld.rdf), "schema:name");
    assertStringIncludes(JSON.stringify(jsonld.rdf), "Ada");

    const turtle = await wiki.export([ada], { format: "turtle" });
    assertEquals(turtle.ok, true);
    assertStringIncludes(turtle.output, "schema:name");
    assertStringIncludes(turtle.output, "Ada");
  } finally {
    cleanup(root);
  }
});

test("export rejects deferred RDF/XML output and raw multi-file exports", async () => {
  const { root, ada, bob, wiki } = setup();
  try {
    const xml = await wiki.export([ada], { format: "xml" });
    assertEquals(xml.ok, false);
    assertStringIncludes(
      xml.error_message ?? "",
      "RDF/XML serialization is deferred",
    );

    const multiple = await wiki.export([ada, bob], { format: "turtle" });
    assertEquals(multiple.ok, false);
    assertStringIncludes(multiple.error_message ?? "", "single FILE");
  } finally {
    cleanup(root);
  }
});

test("export reports a selected document without metadata", async () => {
  const { root, wiki } = setup();
  try {
    const path = join(root, "wiki", "Plain.md");
    sys.writeTextFileSync(path, "# Plain\n");
    const result = await wiki.export([path]);
    assertEquals(result.ok, false);
    assertStringIncludes(
      result.error_message ?? "",
      "No valid document metadata",
    );
  } finally {
    cleanup(root);
  }
});

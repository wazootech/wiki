import { readFileSync } from "node:fs";
import { test } from "node:test";
import { assert, assertEquals } from "@std/assert";
import { findingCode } from "../src/wiki/finding_codes.ts";

test("documented finding codes match the CLI and stay unique", () => {
  const docs = readFileSync(
    new URL("../docs/wiki/wiki_check.md", import.meta.url),
    "utf8",
  );
  const seen = new Set<string>();
  const rows = docs.matchAll(
    /^\|\s+`(\w+)`\s+\|\s+(E1\d\d)\s+\|\s+(W2\d\d|—)\s+\|/gm,
  );
  for (const [, rule, error, warning] of rows) {
    assertEquals(findingCode(rule!, "error"), error);
    assert(!seen.has(error!));
    seen.add(error!);
    if (warning !== "—") assertEquals(findingCode(rule!, "warning"), warning);
  }
  assertEquals(seen.size, 18);
});

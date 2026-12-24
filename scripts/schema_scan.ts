/**
 * Lists namespaces on wazoo.dev that code uses and https://schema.wazoo.dev/
 * does not list. It reads the tracked files of the checkouts that you name, and
 * can't tell a namespace from a web address, so check each line by hand.
 *
 *     bun scripts/schema_scan.ts ../reasoner ../worlds-api
 *
 * Don't run it in CI: some of the repositories are private.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { schemaSite } from "./build_schema.ts";

const CODE = /\.(ts|tsx|js|mjs|py|ttl|trig|nt|nq|rq|jsonl?|jsonld|ya?ml|mdx?)$/;

/** A namespace: up to a `#`, or quoted text that ends in `/`, or `urn:wazoo:`. */
const NAMESPACES =
  /https?:\/\/(?:[\w-]+\.)*wazoo\.dev\/(?:[\w./~-]*#|(?:[\w./~-]*\/)?(?=["'`>]))|urn:wazoo:[a-z-]+:/g;

/** The namespaces in `text` that no text in `known` contains. */
export function missingNamespaces(text: string, known: string): string[] {
  const found = new Set(text.match(NAMESPACES));
  return [...found].filter((namespace) => !known.includes(namespace));
}

if (import.meta.main) {
  // The index pages and the notes on them, with `&lt;` for each placeholder.
  const known = Object.values(schemaSite()).join("\n");
  for (const checkout of process.argv.slice(2)) {
    const git = ["-C", checkout, "ls-files", "-z"];
    const files = execFileSync("git", git, { encoding: "utf8" })
      .split("\0")
      .filter((path) => CODE.test(path));
    const text = files.map((path) => {
      try {
        return readFileSync(join(checkout, path), "utf8");
      } catch {
        return ""; // A tracked file can be missing from the checkout.
      }
    });
    for (const namespace of missingNamespaces(text.join("\n"), known)) {
      console.log(`${basename(resolve(checkout))}\t${namespace}`);
    }
  }
}

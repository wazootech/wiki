import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * writeVault writes a small wiki to `<folder>/vault`. Its one person is valid
 * only with a name.
 */
export function writeVault(folder: string): void {
  mkdirSync(join(folder, "vault/wiki"), { recursive: true });
  const files = {
    "wiki.yml": `wiki:
  input: [wiki]
graph:
  context:
    schema: https://schema.org/
    sh: http://www.w3.org/ns/shacl#
    wiki: https://wiki.example.org/
`,
    "wiki/Ada.md":
      "---\ntype: schema:Person\nschema:name: Ada\n---\n\n# Ada\n\nA person.\n",
    "wiki/Person_Shape.md": `---
type: sh:NodeShape
sh:targetClass: schema:Person
sh:property:
  - sh:path: schema:name
    sh:minCount: 1
---

# Person Shape
`,
    "wiki/classes.ttl":
      "<https://schema.org/Person> <http://www.w3.org/2000/01/rdf-schema#subClassOf> <https://schema.org/Thing> .\n",
  };
  for (const [path, text] of Object.entries(files)) {
    writeFileSync(join(folder, "vault", path), text);
  }
}

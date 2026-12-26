import { parse } from "@std/yaml";
import { resolve, isAbsolute } from "@std/path";
import { readText, relativeWithin } from "./fspath.ts";
import { mapping, textList, tighten, type Rule } from "./rule_tighten.ts";

/** within prefixes any error from `run` with the file or entry it came from. */
export function within<T>(label: string, run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof Error) error.message = label + ": " + error.message;
    throw error;
  }
}

/** layerRules applies packs in order, then the folder's inline constraints. */
export function layerRules(
  parent: ReadonlyMap<string, Rule>,
  raw: unknown,
  folder: string,
  root: string,
) {
  const rules = new Map(parent);
  const block = mapping(raw, "rules", ["packs", "shapes"]);
  function apply(shapes: unknown) {
    for (const [name, shape] of Object.entries(mapping(shapes, "shapes")))
      rules.set(name, tighten(name, rules.get(name), shape));
  }
  const packs = block.packs === undefined ? [] : block.packs;
  for (const file of textList(packs, "rules.packs"))
    within(file, () => {
      if (isAbsolute(file) || !file.endsWith(".rules"))
        throw new Error("Expected a relative .rules file");
      const path = resolve(folder, file);
      relativeWithin(path, root);
      const pack = mapping(parse(readText(path)), "A pack", ["name", "shapes"]);
      if (typeof pack.name !== "string" || !pack.name.trim())
        throw new Error("Missing pack name");
      apply(pack.shapes);
    });
  if (block.shapes !== undefined) apply(block.shapes);
  return rules;
}

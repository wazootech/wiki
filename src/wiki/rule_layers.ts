import { parse } from "@std/yaml";
import { resolve, isAbsolute } from "@std/path";
import { isMapping } from "./schemas/model.ts";
import { readText, relativeWithin } from "./fspath.ts";

/** Rule represents a named SHACL property constraint after inheritance. */
export interface Rule {
  targetClass: string;
  path: string;
  severity: "warning" | "error";
  minCount: number;
  in: string[] | undefined;
}

/** RuleLoosened identifies a forbidden override across packs or folders. */
export class RuleLoosened extends Error {}

function mapping(value: unknown, keys?: string[]) {
  if (
    !isMapping(value) ||
    (keys && Object.keys(value).some((key) => !keys.includes(key)))
  )
    throw new Error(
      "Invalid rule mapping. Expected " + (keys?.join(", ") ?? "named shapes"),
    );
  return value;
}

function strings(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === "string" && item.length > 0)
  );
}

function tighten(
  name: string,
  previous: Rule | undefined,
  input: unknown,
): Rule {
  const fields = mapping(input, [
    "targetClass",
    "path",
    "minCount",
    "in",
    "severity",
  ]);
  const rule: Record<string, unknown> = {
    severity: "error",
    minCount: 0,
    ...previous,
    ...fields,
  };
  const { targetClass, path, minCount, severity } = rule;
  if (
    !name.trim() ||
    typeof targetClass !== "string" ||
    typeof path !== "string" ||
    typeof minCount !== "number" ||
    !Number.isSafeInteger(minCount) ||
    minCount < 0 ||
    (severity !== "error" && severity !== "warning") ||
    (rule.in !== undefined && (!strings(rule.in) || !rule.in.length)) ||
    (!minCount && !rule.in && !previous)
  )
    throw new Error("Invalid property rule " + name);
  const allowed = previous?.in;
  if (
    previous &&
    (previous.targetClass !== targetClass ||
      previous.path !== path ||
      previous.minCount > minCount ||
      (previous.severity === "error" && severity === "warning") ||
      (allowed &&
        (!rule.in || rule.in.some((item) => !allowed.includes(item)))))
  )
    throw new RuleLoosened("Cannot loosen rule " + name);
  return { targetClass, path, minCount, severity, in: rule.in };
}

/** layerRules applies packs in order, then the folder's inline constraints. */
export function layerRules(
  parent: ReadonlyMap<string, Rule>,
  raw: unknown,
  folder: string,
  root: string,
) {
  const rules = new Map(parent);
  const block = mapping(raw, ["packs", "shapes"]);
  function apply(shapes: unknown) {
    for (const [name, shape] of Object.entries(mapping(shapes)))
      rules.set(name, tighten(name, rules.get(name), shape));
  }
  const packs = block.packs === undefined ? [] : block.packs;
  if (!strings(packs))
    throw new Error("rules.packs expects a list of relative file paths");
  for (const file of packs) {
    if (isAbsolute(file) || !file.endsWith(".rules"))
      throw new Error("Expected a relative .rules file");
    const path = resolve(folder, file);
    relativeWithin(path, root);
    try {
      const pack = mapping(parse(readText(path)), ["name", "shapes"]);
      if (typeof pack.name !== "string" || !pack.name.trim())
        throw new Error("Missing pack name");
      apply(pack.shapes);
    } catch (error) {
      if (error instanceof Error) error.message = file + ": " + error.message;
      throw error;
    }
  }
  if (block.shapes !== undefined) apply(block.shapes);
  return rules;
}

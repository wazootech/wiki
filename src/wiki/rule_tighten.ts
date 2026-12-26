import { isMapping } from "./schemas/model.ts";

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

const FIELDS = ["targetClass", "path", "minCount", "in", "severity"];

/** mapping accepts a plain mapping, so not a date, and names an unknown key. */
export function mapping(value: unknown, label: string, keys?: string[]) {
  const proto: unknown = isMapping(value) && Object.getPrototypeOf(value);
  if (!isMapping(value) || (proto !== Object.prototype && proto !== null))
    throw new Error(label + " must be a mapping");
  const unknown = Object.keys(value).find((key) => keys && !keys.includes(key));
  if (keys && unknown !== undefined)
    throw new Error(
      `${label} has an unknown field "${unknown}". Expected ${keys.join(", ")}`,
    );
  return value;
}

/** textList accepts a list of nonempty strings and names the first bad entry. */
export function textList(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) throw new Error(label + " must be a list");
  return value.map((item: unknown, index) => {
    if (typeof item === "string" && item) return item;
    throw new Error(`${label} entry ${index + 1} must be nonempty text`);
  });
}

function text(value: unknown, label: string): string {
  if (typeof value === "string" && value) return value;
  throw new Error(label + " must be nonempty text");
}

function parseRule(
  label: string,
  previous: Rule | undefined,
  input: unknown,
): Rule {
  const rule: Record<string, unknown> = {
    severity: "error",
    minCount: 0,
    ...previous,
    ...mapping(input, label, FIELDS),
  };
  const targetClass = text(rule.targetClass, label + ".targetClass");
  const path = text(rule.path, label + ".path");
  const { minCount, severity } = rule;
  if (
    typeof minCount !== "number" ||
    !Number.isSafeInteger(minCount) ||
    minCount < 0
  )
    throw new Error(label + ".minCount must be a whole number, 0 or more");
  if (severity !== "error" && severity !== "warning")
    throw new Error(label + ".severity must be error or warning");
  const allowed =
    rule.in === undefined ? undefined : textList(rule.in, label + ".in");
  if (allowed && !allowed.length) throw new Error(label + ".in is empty");
  if (!minCount && !allowed && !previous)
    throw new Error(label + " needs a positive minCount or an in list");
  return { targetClass, path, minCount, severity, in: allowed };
}

/** loosened says which field weakens the inherited rule, if one does. */
function loosened(previous: Rule, next: Rule): string | undefined {
  for (const field of ["targetClass", "path"] as const)
    if (previous[field] !== next[field])
      return `${field} must stay ${previous[field]}`;
  if (previous.minCount > next.minCount)
    return `minCount must be at least ${previous.minCount}`;
  if (previous.severity === "error" && next.severity === "warning")
    return "severity must stay error";
  const extra = next.in?.find((item) => previous.in?.includes(item) === false);
  if (extra !== undefined)
    return `in adds "${extra}". Allowed: ${previous.in?.join(", ")}`;
  return undefined;
}

/** tighten applies one layer's fields to an inherited rule, or starts a new one. */
export function tighten(
  name: string,
  previous: Rule | undefined,
  input: unknown,
): Rule {
  if (!name.trim()) throw new Error("A rule needs a name");
  const rule = parseRule("shapes." + name, previous, input);
  const reason = previous && loosened(previous, rule);
  if (reason) throw new RuleLoosened(`Cannot loosen rule ${name}: ${reason}`);
  return rule;
}

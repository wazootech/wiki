import { dirname, join, relative, resolve, isAbsolute } from "@std/path";
import { parse } from "@std/yaml";
import type { Config } from "./config.ts";
import { isFile, readText, relativeWithin } from "./fspath.ts";
import { RULE_FILENAMES } from "./paths.ts";
import { layerRules, type Rule } from "./rule_layers.ts";
import { ruleShapes } from "./rule_shapes.ts";
import { isMapping } from "./schemas/model.ts";

/** Scope is the rules in force for one folder, and their compiled shapes. */
export interface Scope {
  rules: ReadonlyMap<string, Rule>;
  graph: ReturnType<typeof ruleShapes>;
}

/** ruleFile finds the folder's own rules, and refuses to choose between two. */
function ruleFile(config: Config, folder: string): string | undefined {
  const files = RULE_FILENAMES.map((name) => join(folder, name)).filter(
    (file) => isFile(file) && !config.isExcluded(file),
  );
  if (files.length > 1)
    throw new Error(
      folder + " has both " + RULE_FILENAMES.join(" and ") + ". Keep one.",
    );
  return files[0];
}

/** scopes returns a lookup from a folder to the rules in force there. */
export function scopes(config: Config) {
  const root = resolve(config.config_root);
  function compile(
    parent: ReadonlyMap<string, Rule>,
    raw: unknown,
    folder: string,
  ): Scope {
    const rules = layerRules(parent, raw, folder, root);
    return { rules, graph: ruleShapes(rules, config) };
  }
  const base = compile(
    new Map(),
    config.rules === undefined ? {} : config.rules,
    root,
  );
  const cache = new Map<string, Scope>([[root, base]]);
  function lookup(folder: string): Scope {
    const known = cache.get(folder);
    if (known) return known;
    const rel = relative(root, folder);
    // Installed sources carry their own full configs, which are not our layers.
    if (/^\.wiki(?:[\\/]|$)/.test(rel)) return base;
    if (isAbsolute(rel) || /^\.\.(?:[\\/]|$)/.test(rel)) {
      const outside = ruleFile(config, folder);
      if (outside) throw new Error(outside + " is outside the wiki root");
      return base;
    }
    const parent = lookup(dirname(folder));
    const file = ruleFile(config, folder);
    let current = parent;
    if (file) {
      relativeWithin(file, root);
      try {
        const data = parse(readText(file));
        if (
          !isMapping(data) ||
          !Object.hasOwn(data, "rules") ||
          Object.keys(data).length !== 1
        )
          throw new Error(
            "Expected only rules. If this is another wiki's config, add it to wiki.exclude",
          );
        current = compile(parent.rules, data.rules, folder);
      } catch (error) {
        if (error instanceof Error) error.message = file + ": " + error.message;
        throw error;
      }
    }
    cache.set(folder, current);
    return current;
  }
  return lookup;
}

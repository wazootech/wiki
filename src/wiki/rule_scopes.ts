import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "@std/path";
import { parse } from "@std/yaml";
import type { Config } from "./config.ts";
import { isFile, readText, relativeWithin } from "./fspath.ts";
import { isConfigFile, RULE_FILENAMES } from "./paths.ts";
import { layerRules, within } from "./rule_layers.ts";
import type { Rule } from "./rule_tighten.ts";
import { ruleShapes } from "./rule_shapes.ts";
import { shaclValidator } from "./shacl.ts";
import { isMapping } from "./schemas/model.ts";
import * as sys from "./sys.ts";

/** Scope is the rules in force for one folder, and a check against them. */
export interface Scope {
  rules: ReadonlyMap<string, Rule>;
  validate: ReturnType<typeof shaclValidator>;
}

/** configFiles lists the config names in a folder as the disk spells them. */
function configFiles(config: Config, folder: string): string[] {
  let names: string[];
  try {
    names = [...sys.readDirSync(folder)].map((entry) => entry.name);
  } catch (error) {
    // A folder that a page edit is about to create isn't on disk yet.
    if (sys.isNotFound(error)) return [];
    throw error;
  }
  return names
    .filter((name) => isConfigFile(name))
    .map((name) => join(folder, name))
    .filter((file) => isFile(file) && !config.isExcluded(file));
}

/**
 * ruleFile finds the folder's own rules. It refuses to choose between two, and
 * refuses a spelling that only some systems would find.
 */
function ruleFile(files: string[]): string | undefined {
  const wrong = files.find((file) => !RULE_FILENAMES.includes(basename(file)));
  if (wrong)
    throw new Error(
      wrong +
        " is not read as rules. Name it wiki.yml, or add it to wiki.exclude",
    );
  if (files.length > 1)
    throw new Error(
      dirname(files[0]!) + " has both wiki.yml and wiki.yaml. Keep one",
    );
  return files[0];
}

/** onlyRules returns the rules of a file that holds nothing else. */
function onlyRules(data: unknown): { rules: unknown } | undefined {
  return isMapping(data) &&
    Object.hasOwn(data, "rules") &&
    Object.keys(data).length === 1
    ? { rules: data.rules }
    : undefined;
}

/** scopes returns a lookup from a folder to the rules in force there. */
export function scopes(config: Config) {
  const root = resolve(config.config_root);
  function compile(parent: Scope["rules"], raw: unknown, folder: string) {
    const rules = layerRules(parent, raw, folder, root);
    return { rules, validate: shaclValidator(ruleShapes(rules, config)) };
  }

  function rootScope(): Scope {
    const loaded = within(config.config_name || "Config", () =>
      compile(new Map(), config.rules === undefined ? {} : config.rules, root),
    );
    // wiki.json and wiki.toml are main configs here, not misnamed rules.
    const file = ruleFile(
      configFiles(config, root).filter((path) => /\.ya?ml$/i.test(path)),
    );
    if (!file) return loaded;
    return within(file, () => {
      // A full config here is the loaded one, or an alternative to it. Rules
      // alone are a layer; for the loaded file itself, applying them again
      // changes nothing.
      const layer = onlyRules(parse(readText(file)));
      return layer ? compile(loaded.rules, layer.rules, root) : loaded;
    });
  }

  const base = rootScope();
  const cache = new Map<string, Scope>([[root, base]]);
  function lookup(folder: string): Scope {
    const known = cache.get(folder);
    if (known) return known;
    const rel = relative(root, folder);
    // Installed sources carry their own full configs, which are not our layers.
    if (/^\.wiki(?:[\\/]|$)/.test(rel)) return base;
    const file = ruleFile(configFiles(config, folder));
    let current = base;
    if (isAbsolute(rel) || /^\.\.(?:[\\/]|$)/.test(rel)) {
      if (file) throw new Error(file + " is outside the wiki root");
    } else {
      const parent = lookup(dirname(folder));
      current = file
        ? within(file, () => {
            relativeWithin(file, root);
            const layer = onlyRules(parse(readText(file)));
            if (!layer)
              throw new Error(
                "Expected only rules. If this is another wiki's config, add it to wiki.exclude",
              );
            return compile(parent.rules, layer.rules, folder);
          })
        : parent;
    }
    cache.set(folder, current);
    return current;
  }
  return lookup;
}

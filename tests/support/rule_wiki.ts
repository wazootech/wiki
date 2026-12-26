import { dirname, join } from "@std/path";
import * as sys from "../../src/wiki/sys.ts";
import { runCheck } from "../../src/wiki/audit.ts";
import { Config } from "../../src/wiki/config.ts";

export const ROOT_RULES =
  'rules: {shapes: {name: {targetClass: "schema:Person", path: "schema:name", in: [Ada, Bo]}}}';
export const ONLY_ADA = "rules: {shapes: {name: {in: [Ada]}}}";
export const person = (name: string) =>
  `---\ntype: schema:Person\nschema:name: ${name}\n---\n# Person\n`;

/** withWiki runs a test in a throwaway wiki whose root rule allows Ada and Bo. */
export async function withWiki(
  body: (
    root: string,
    write: (file: string, text: string) => void,
    check: () => Promise<string[]>,
  ) => Promise<void>,
) {
  const root = sys.makeTempDirSync();
  const write = (file: string, text: string) => {
    const path = join(root, file);
    sys.mkdirSync(dirname(path), { recursive: true });
    sys.writeTextFileSync(path, text);
  };
  write("wiki.yml", "wiki: {input: [wiki]}\n" + ROOT_RULES);
  try {
    await body(root, write, async () =>
      (await runCheck(Config.load(root))).errors.map(
        (issue) => `${issue.code} ${issue.route ?? issue.message}`,
      ),
    );
  } finally {
    sys.removeSync(root, { recursive: true });
  }
}

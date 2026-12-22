import * as sys from "../src/wiki/sys.ts";
import { test } from "node:test";
import {
  assert,
  assertEquals,
  assertFalse,
  assertStringIncludes,
} from "@std/assert";
import {
  type CommandResult,
  type InstallTarget,
  isNpmRuntime,
  isPypiInstall,
  isWikiDenoShimText,
  NPM_METADATA_URL,
  npmPackageOf,
  runUpgrade,
  type UpgradeDependencies,
  type UpgradeOptions,
} from "../src/wiki/upgrade.ts";

const outdatedMetadata = {
  name: "@wazootech/wiki",
  "dist-tags": { latest: "0.1.4" },
  versions: {
    "0.1.2": {},
    "0.1.3": {},
    "0.1.4": {},
  },
};

function harness(overrides: Partial<UpgradeDependencies> = {}) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const fetched: string[] = [];
  const commands: { executable: string; args: readonly string[] }[] = [];
  const prompts: string[] = [];
  let targetLookups = 0;
  const dependencies: UpgradeDependencies = {
    fetchMetadata: (url) => {
      fetched.push(url);
      return Promise.resolve(Response.json(outdatedMetadata));
    },
    runCommand: (executable, args) => {
      commands.push({ executable, args });
      return Promise.resolve({ code: 0, stdout: "installed\n", stderr: "" });
    },
    confirm: (message) => {
      prompts.push(message);
      return Promise.resolve(true);
    },
    findInstallTarget: () => {
      targetLookups++;
      return Promise.resolve({ kind: "global", root: "/tmp/deno" });
    },
    stdout: (text) => stdout.push(text),
    stderr: (text) => stderr.push(text),
    currentVersion: "0.1.2",
    denoExecutable: sys.execPath(),
    ...overrides,
  };
  return {
    dependencies,
    stdout,
    stderr,
    fetched,
    commands,
    prompts,
    targetLookups: () => targetLookups,
  };
}

const check: UpgradeOptions = { checkOnly: true, yes: false, verbose: false };
const promptUpgrade: UpgradeOptions = {
  checkOnly: false,
  yes: false,
  verbose: false,
};
const automaticUpgrade: UpgradeOptions = {
  checkOnly: false,
  yes: true,
  verbose: false,
};

test("upgrade check reports an available version and returns outdated status", async () => {
  const state = harness();
  const code = await runUpgrade(check, state.dependencies);

  assertEquals(code, 1);
  assertEquals(state.fetched, [NPM_METADATA_URL]);
  assertEquals(state.stdout, ["Update available: 0.1.2 -> 0.1.4"]);
  assertEquals(state.stderr, []);
  assertEquals(state.commands, []);
  assertEquals(state.prompts, []);
  assertEquals(state.targetLookups(), 0);
});

test("upgrade check is successful when already current", async () => {
  const state = harness({
    currentVersion: "0.1.4",
  });
  const code = await runUpgrade(check, state.dependencies);

  assertEquals(code, 0);
  assertEquals(state.stdout, ["You're up to date (0.1.4)."]);
  assertEquals(state.commands, []);
  assertEquals(state.prompts, []);
});

/** metadataOf answers with an npm package document. */
function metadataOf(
  latest: string | undefined,
  versions: Record<string, object>,
): Partial<UpgradeDependencies> {
  const document = { "dist-tags": latest ? { latest } : {}, versions };
  return { fetchMetadata: () => Promise.resolve(Response.json(document)) };
}

test("the check asks npm for the package's new name", () => {
  assertEquals(NPM_METADATA_URL, "https://registry.npmjs.org/@wazootech/wiki");
});

test("the latest tag decides, even when a higher version exists", async () => {
  const state = harness(
    metadataOf("0.1.8", { "0.1.8": {}, "0.1.9": {}, "0.2.0-beta.2": {} }),
  );
  assertEquals(await runUpgrade(check, state.dependencies), 1);
  assertEquals(state.stdout, ["Update available: 0.1.2 -> 0.1.8"]);
});

test("without a usable latest tag, the highest stable version that isn't deprecated wins", async () => {
  const versions = {
    "0.1.9": {},
    "0.1.10": { deprecated: "broken" },
    "0.2.0-beta.10": {},
  };
  for (const latest of [undefined, "0.1.10", "0.2.0-beta.10"]) {
    const state = harness(metadataOf(latest, versions));
    assertEquals(await runUpgrade(check, state.dependencies), 1);
    assertEquals(state.stdout, ["Update available: 0.1.2 -> 0.1.9"]);
  }
});

test("upgrade steps aside when npm cannot answer", async () => {
  const network = harness({
    fetchMetadata: () => Promise.reject(new Error("offline")),
  });
  assertEquals(await runUpgrade(check, network.dependencies), 0);
  assertStringIncludes(network.stdout[0]!, "Cannot reach npm");
  assertStringIncludes(network.stdout[0]!, "offline");
});

test("upgrade steps aside on non-404 npm HTTP failures", async () => {
  const state = harness({
    fetchMetadata: () =>
      Promise.resolve(
        new Response("unavailable", {
          status: 503,
          statusText: "Service Unavailable",
        }),
      ),
  });

  assertEquals(await runUpgrade(check, state.dependencies), 0);
  assertStringIncludes(state.stdout[0]!, "HTTP 503 Service Unavailable");
});

test("before the new package's first release, upgrade installs nothing and doesn't say up to date", async () => {
  const notThere = {
    fetchMetadata: () =>
      Promise.resolve(new Response('{"error":"Not found"}', { status: 404 })),
  };
  // npm's placeholder, and the candidate that the package is created with.
  // npm points `latest` at the candidate until a stable version is out.
  const candidateOnly = metadataOf("0.7.4-rc.0", {
    "0.0.0-stage": {},
    "0.7.4-rc.0": {},
  });
  for (const registry of [notThere, candidateOnly]) {
    for (const options of [check, automaticUpgrade]) {
      const state = harness({
        ...registry,
        currentVersion: "0.7.3",
        findInstallTarget: () => {
          throw new Error("findInstallTarget must not run when deferred");
        },
      });
      assertEquals(await runUpgrade(options, state.dependencies), 0);
      assertEquals(state.stdout, [
        "New versions of Wiki are published on npm as @wazootech/wiki, which has no release yet, so there is nothing to upgrade to.",
      ]);
      assertEquals(state.stderr, []);
      assertEquals(state.commands, []);
    }
  }
});

test("upgrade check rejects malformed npm metadata", async () => {
  for (const metadata of [
    { "dist-tags": {} },
    { versions: { "0.7.4": { deprecated: "moved" } } },
  ]) {
    const state = harness({
      fetchMetadata: () => Promise.resolve(Response.json(metadata)),
    });
    assertEquals(await runUpgrade(check, state.dependencies), 1);
    assertStringIncludes(state.stderr[0]!, "Invalid npm package metadata");
  }
});

test("declining the default confirmation never invokes the installer", async () => {
  const state = harness({
    confirm: (message) => {
      state.prompts.push(message);
      return Promise.resolve(false);
    },
  });
  const code = await runUpgrade(promptUpgrade, state.dependencies);

  assertEquals(code, 0);
  assertEquals(state.prompts, ["Upgrade now?"]);
  assertEquals(state.commands, []);
  assertEquals(state.stdout.at(-1), "Upgrade cancelled.");
});

test("non-interactive confirmation failure fails closed", async () => {
  const state = harness({
    confirm: () =>
      Promise.reject(new Error("confirmation required; rerun with --yes")),
  });
  const code = await runUpgrade(promptUpgrade, state.dependencies);

  assertEquals(code, 1);
  assertStringIncludes(state.stderr[0]!, "confirmation required");
  assertEquals(state.commands, []);
});

test("confirmation installs the exact npm version into the existing global root", async () => {
  const state = harness();
  const code = await runUpgrade(promptUpgrade, state.dependencies);

  assertEquals(code, 0);
  assertEquals(state.commands.length, 1);
  assertEquals(state.commands[0]!.executable, sys.execPath());
  assertEquals(state.commands[0]!.args, [
    "install",
    "--global",
    "--force",
    "--no-config",
    "--allow-all",
    "--name",
    "wiki",
    "--root",
    "/tmp/deno",
    "npm:@wazootech/wiki@0.1.4",
  ]);
  assertEquals(state.stdout.at(-1), "Upgraded to 0.1.4.");
});

test("--yes skips confirmation and still uses the injected command runner", async () => {
  const state = harness();
  const code = await runUpgrade(automaticUpgrade, state.dependencies);

  assertEquals(code, 0);
  assertEquals(state.prompts, []);
  assertEquals(state.commands.length, 1);
});

test("an install that can't be replaced is never asked to confirm", async () => {
  const state = harness({
    findInstallTarget: () =>
      Promise.resolve({ kind: "standalone", path: "/tmp/wiki" }),
  });
  assertEquals(await runUpgrade(promptUpgrade, state.dependencies), 1);
  assertEquals(state.prompts, []);
  assertStringIncludes(state.stderr[0]!, "standalone wiki binary");
});

test("non-global and standalone installs are not overwritten", async () => {
  const targets: InstallTarget[] = [
    { kind: "non-global" },
    { kind: "standalone", path: "/tmp/wiki" },
  ];
  for (const target of targets) {
    const state = harness({
      findInstallTarget: () => Promise.resolve(target),
    });
    const code = await runUpgrade(automaticUpgrade, state.dependencies);
    assertEquals(code, 1);
    assertEquals(state.commands, []);
    assertEquals(state.prompts, []);
    assertStringIncludes(
      state.stderr.join("\n"),
      target.kind === "standalone"
        ? "standalone wiki binary"
        : "not installed as a global Deno command",
    );
    if (target.kind === "non-global") {
      assertStringIncludes(
        state.stderr.join("\n"),
        "npm install -g @wazootech/wiki@latest",
      );
      assertStringIncludes(
        state.stderr.join("\n"),
        "--name wiki npm:@wazootech/wiki@0.1.4",
      );
    } else {
      // A copied PyPI binary (uv tool / pipx on Windows) lands here too.
      assertStringIncludes(
        state.stderr.join("\n"),
        "pip install -U wazootech-wiki",
      );
    }
  }
});

test("an npm install under the new name is told how to update through npm or Bun", async () => {
  const state = harness({
    findInstallTarget: () =>
      Promise.resolve({ kind: "npm", packageName: "@wazootech/wiki" }),
  });
  assertEquals(await runUpgrade(automaticUpgrade, state.dependencies), 1);
  assertEquals(state.commands, []);
  const message = state.stderr.join("\n");
  assertStringIncludes(message, "installed from npm (@wazootech/wiki)");
  assertStringIncludes(message, "npm install -g @wazootech/wiki@latest");
  assertStringIncludes(message, "bun add -g @wazootech/wiki@latest");
  assertFalse(message.includes("wazootech-wiki"), message);
});

test("an npm install under the old name is told to switch packages", async () => {
  const state = harness({
    findInstallTarget: () =>
      Promise.resolve({ kind: "npm", packageName: "wazootech-wiki" }),
  });
  assertEquals(await runUpgrade(automaticUpgrade, state.dependencies), 1);
  assertEquals(state.commands, []);
  const message = state.stderr.join("\n");
  assertStringIncludes(message, "wazootech-wiki is now @wazootech/wiki");
  // npm refuses to replace the old package's `wiki` command, so order matters.
  const remove = message.indexOf("npm uninstall -g wazootech-wiki");
  const install = message.indexOf("npm install -g @wazootech/wiki");
  assert(remove > 0 && remove < install, message);
});

test("npmPackageOf recognises the old name, the new name, and neither", () => {
  const root = "file:///C:/Program%20Files/nodejs/node_modules";
  const cases: [string, string | null][] = [
    [`${root}/wazootech-wiki/dist/upgrade.js`, "wazootech-wiki"],
    [`${root}/@wazootech/wiki/dist/upgrade.js`, "@wazootech/wiki"],
    // pnpm's layout.
    [
      "file:///p/node_modules/.pnpm/@wazootech+wiki@0.7.4/node_modules/@wazootech/wiki/dist/upgrade.js",
      "@wazootech/wiki",
    ],
    ["file:///home/a/wiki/src/wiki/upgrade.ts", null],
    [`${root}/@wazootech/wiki/node_modules/other/index.js`, null],
  ];
  for (const [url, expected] of cases)
    assertEquals(npmPackageOf(url), expected);
});

test("a global Deno command is recognised from JSR and from npm", () => {
  const shim = (specifier: string) =>
    `#!/bin/sh\n# generated by deno install\ndeno "run" "--allow-all" "--config" "/r/bin/.wiki/deno.json" "${specifier}" "$@"\n`;
  for (const specifier of [
    "jsr:@wazoo/wiki@0.7.2/cli",
    "https://jsr.io/@wazoo/wiki/0.7.2/src/wiki/cli.ts",
    "npm:@wazootech/wiki@0.7.4",
    "npm:@wazootech/wiki",
    "npm:wazootech-wiki@0.7.3",
  ]) {
    assert(isWikiDenoShimText(shim(specifier)), specifier);
  }
  for (const specifier of [
    "npm:@wazootech/wiki-other@1.0.0",
    "npm:@someone/wiki@1.0.0",
    "jsr:@wazoo/wiki-other@1.0.0/cli",
  ]) {
    assertFalse(isWikiDenoShimText(shim(specifier)), specifier);
  }
  assertFalse(isWikiDenoShimText('node "npm:@wazootech/wiki@0.7.4"'));
});

test("Node and Bun are recognised as the npm runtime", () => {
  for (const path of ["/usr/bin/node", "/home/a/.bun/bin/bun", "node.exe"]) {
    assert(isNpmRuntime(path), path);
  }
  for (const path of ["/usr/bin/deno", "/usr/local/bin/wiki", "nodemon"]) {
    assertFalse(isNpmRuntime(path), path);
  }
});

test("installer failure is surfaced and returns failure", async () => {
  const result: CommandResult = {
    code: 1,
    stdout: "",
    stderr: "permission denied",
  };
  const state = harness({
    runCommand: () => Promise.resolve(result),
  });
  const code = await runUpgrade(automaticUpgrade, state.dependencies);

  assertEquals(code, 1);
  assertStringIncludes(state.stderr[0]!, "Upgrade failed");
  assertStringIncludes(state.stderr[0]!, "permission denied");
  assertEquals(state.stdout.at(-1), "Update available: 0.1.2 -> 0.1.4");
});

test("a release Deno finds too new comes with the command that installs it", async () => {
  const state = harness({
    runCommand: () =>
      Promise.resolve({
        code: 1,
        stdout: "",
        stderr:
          "error: Could not find npm package '@wazootech/wiki' matching '0.1.4'.\n\nA newer matching version was found, but it was not used because it was newer than the specified minimum dependency date of 2026-12-01.",
      }),
  });
  assertEquals(await runUpgrade(automaticUpgrade, state.dependencies), 1);
  assertStringIncludes(
    state.stderr[1]!,
    '--minimum-dependency-age=0 --name wiki --root "/tmp/deno" npm:@wazootech/wiki@0.1.4',
  );
});

test("verbose mode exposes installer invocation and output", async () => {
  const state = harness({
    runCommand: () =>
      Promise.resolve({
        code: 0,
        stdout: "installed package\n",
        stderr: "installer detail\n",
      }),
  });
  const code = await runUpgrade(
    { ...automaticUpgrade, verbose: true },
    state.dependencies,
  );

  assertEquals(code, 0);
  assertStringIncludes(state.stdout.join("\n"), "deno");
  assertStringIncludes(state.stdout.join("\n"), "npm:@wazootech/wiki@0.1.4");
  assertStringIncludes(state.stdout.join("\n"), "installed package");
  assertStringIncludes(state.stderr.join("\n"), "installer detail");
});

test("a PyPI-installed binary points at pip instead of being overwritten", async () => {
  const state = harness({
    findInstallTarget: () =>
      Promise.resolve({ kind: "pypi", path: "/venv/bin/wiki" }),
  });
  assertEquals(await runUpgrade(automaticUpgrade, state.dependencies), 1);
  assertEquals(state.commands, []);
  const message = state.stderr.join("\n");
  assertStringIncludes(message, "installed from PyPI");
  assertStringIncludes(message, "pip install -U wazootech-wiki");
  assertStringIncludes(message, "uv tool upgrade wazootech-wiki");
});

/**
 * Lay out a Python prefix with the binary at `scriptRel` and, when `record`
 * is given, a `wazootech_wiki` dist-info under `siteRel` whose RECORD holds
 * those lines. Returns the binary's path.
 */
async function pythonPrefix(
  scriptRel: string,
  siteRel: string,
  record?: readonly string[],
  distInfo = "wazootech_wiki-0.2.0.dist-info",
): Promise<string> {
  const root = await sys.makeTempDir({ prefix: "wiki-pypi-" });
  const binary = `${root}/${scriptRel}`;
  await sys.mkdir(binary.slice(0, binary.lastIndexOf("/")), {
    recursive: true,
  });
  await sys.writeFile(binary, new Uint8Array());
  if (record) {
    const info = `${root}/${siteRel}/${distInfo}`;
    await sys.mkdir(info, { recursive: true });
    await sys.writeTextFile(`${info}/RECORD`, record.join("\n") + "\n");
  }
  return binary;
}

test("isPypiInstall finds the RECORD entry in every Python layout", async () => {
  const layouts: [string, string, string][] = [
    // POSIX venv, `pip install --user`, and `uv tool install`.
    ["bin/wiki", "lib/python3.12/site-packages", "../../../bin/wiki"],
    // Debian's system pip.
    ["bin/wiki", "lib/python3/dist-packages", "../../../bin/wiki"],
    // Windows venv or system Python.
    ["Scripts/wiki.exe", "Lib/site-packages", "../../Scripts/wiki.exe"],
    // Windows `pip install --user` (%APPDATA%\Python\Python312).
    ["Scripts/wiki.exe", "site-packages", "../Scripts/wiki.exe"],
  ];
  for (const [script, site, entry] of layouts) {
    const binary = await pythonPrefix(script, site, [
      "wiki/__init__.py,sha256=abc,10",
      `${entry},sha256=def,159622069`,
      "wazootech_wiki-0.2.0.dist-info/RECORD,,",
    ]);
    assertEquals(isPypiInstall(binary), true, script + " in " + site);
  }
});

test("isPypiInstall needs RECORD to list this exact binary", async () => {
  // A standalone copied into a scripts directory beside an unrelated install.
  const copied = await pythonPrefix(
    "bin/wiki",
    "lib/python3.12/site-packages",
    ["wiki/__init__.py,sha256=abc,10", "../../../bin/other,sha256=def,1"],
  );
  assertEquals(isPypiInstall(copied), false);
  // A scripts directory with no wazootech_wiki dist-info at all.
  assertEquals(
    isPypiInstall(
      await pythonPrefix("bin/wiki", "lib/python3.12/site-packages"),
    ),
    false,
  );
  // Another package's RECORD naming a `wiki` script does not count.
  const foreign = await pythonPrefix(
    "bin/wiki",
    "lib/python3.12/site-packages",
    ["../../../bin/wiki,sha256=def,1"],
    "some_other_wiki-1.0.dist-info",
  );
  assertEquals(isPypiInstall(foreign), false);
});

test("upgrade dry-run reports the version without installing even with --yes", async () => {
  const state = harness();
  assertEquals(
    await runUpgrade({ ...automaticUpgrade, dryRun: true }, state.dependencies),
    0,
  );
  assertEquals(state.stdout, ["Update available: 0.1.2 -> 0.1.4"]);
  assertEquals(state.commands, []);
  assertEquals(state.prompts, []);
  assertEquals(state.targetLookups(), 0);
});

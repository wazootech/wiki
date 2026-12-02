---
type: TechArticle
description: Check for Wiki CLI updates and upgrade supported installations.
---

# `wiki upgrade`

`wiki upgrade` compares the installed CLI version with the latest [`@wazootech/wiki`](https://www.npmjs.com/package/@wazootech/wiki) release on npm. What it does next depends on how `wiki` was installed:

| Installed with                                | What `wiki upgrade` does                                                |
| --------------------------------------------- | ----------------------------------------------------------------------- |
| `deno install --global`, from JSR or npm      | Installs the new version in place, from npm                             |
| npm or Bun, as `@wazootech/wiki`              | Prints the npm and Bun commands to run                                  |
| npm or Bun, as `wazootech-wiki` (up to 0.7.3) | Prints the commands that replace the old package with `@wazootech/wiki` |
| pip or uv (`wazootech-wiki` on PyPI)          | Prints the pip and uv commands to run                                   |
| A standalone binary                           | Links to [GitHub Releases](https://github.com/wazootech/wiki/releases)  |

Up to 0.7.2, `wiki upgrade` looked for new versions on JSR, where 0.7.3 is the last one. Upgrade to 0.7.3 or newer to be told about later versions.

## When npm cannot answer

When npm cannot be reached, or `@wazootech/wiki` has no release there yet, `wiki upgrade` **steps aside rather than failing**: it explains why and exits **0**, having installed nothing. This is a no-op, not a success report — the message says which happened, so "could not check" is never mistaken for "you are up to date".

## Usage

```bash
wiki upgrade -c          # check only; exit 1 if outdated
wiki upgrade             # prompt to upgrade when outdated
wiki upgrade -y          # upgrade without prompt
wiki upgrade -y -v       # show Deno install output
```

## Options

| Flag              | Description                        |
| ----------------- | ---------------------------------- |
| `-c`, `--check`   | Report status only; do not install |
| `-y`, `--yes`     | Skip confirmation                  |
| `-v`, `--verbose` | Show Deno install output           |

## The npm package's new name

After 0.7.3, the npm package `wazootech-wiki` is `@wazootech/wiki`, and the old name gets no new versions. Both install the `wiki` command, so remove the old package first:

```bash
npm uninstall -g wazootech-wiki
npm install -g @wazootech/wiki
```

The package on PyPI is still `wazootech-wiki`, and the standalone binaries keep their names. To update a standalone binary, download the current one from [GitHub Releases](https://github.com/wazootech/wiki/releases), verify it against `SHA256SUMS`, and replace the installed file.

## Deno's one-day delay

Deno doesn't install a release that is less than a day old. If it refuses one, `wiki upgrade` leaves the installed version alone and prints the command that installs the new one anyway.

## Related

- [Getting Started](Getting_Started.md)

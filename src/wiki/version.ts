/**
 * Engine version, mirrored from `package.json#version`.
 *
 * `tests/version_test.ts` asserts this constant against `package.json`,
 * `pyproject.toml`, and `docs/wiki/wiki.md`.
 *
 * Kept as a literal rather than read from `package.json` at runtime so that
 * compiled binaries need no filesystem access to report their version.
 */
export const VERSION = "0.7.4";

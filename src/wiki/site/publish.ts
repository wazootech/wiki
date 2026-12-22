import { cliFlags } from "../cli_flags.ts";
import * as sys from "../sys.ts";
import { dirname, join, resolve } from "@std/path";
import { isFile, pathExists } from "../fspath.ts";
import type { Wiki } from "../wiki.ts";

import { buildAssetManifest, iterAssetFiles } from "../assets.ts";
import {
  buildPageManifest,
  detectOutputCollisions,
  pageOutputPath,
} from "../paths.ts";
import {
  AuditReport,
  type BuildOptions,
  type BuildResult,
} from "../schemas/reports.ts";
import { buildIndexHtml, buildPageHtml } from "./html.ts";
import { buildSite } from "./build.ts";
import {
  outputSubdirectory,
  relativeOutputPath,
  validateOutputDir,
} from "./output_dir.ts";
import { publicConfig, publicLeaks, visibilityErrors } from "./public.ts";

function failedBuild(message: string): BuildResult {
  return {
    ok: false,
    page_count: 0,
    asset_count: 0,
    written_paths: [],
    error_message: message,
  };
}

export async function buildStaticSite(
  wiki: Wiki,
  options: BuildOptions,
): Promise<BuildResult> {
  const config = wiki.config;
  // Strict builds validate all blocks before changing Markdown or site output.
  const preview = options.strict || options.dry_run;
  let renderPending = false;
  if (options.render_first) {
    const renderOptions = {
      ...(options.reload_graph ? { reload: true } : {}),
      ...(preview ? { check: true } : {}),
      ...(options.disk_cache && !preview ? { cache: true } : {}),
    };
    const rendered = await wiki.render(null, renderOptions);
    if (options.strict && rendered.error_count)
      return failedBuild(rendered.render_errors.join("\n"));
    renderPending =
      !!options.strict && !options.dry_run && rendered.stale_files.length > 0;
  }

  if (!config.wiki.input.some((path) => pathExists(path))) {
    const directories = config.wiki.input.join(", ");
    return {
      ok: false,
      page_count: 0,
      asset_count: 0,
      written_paths: [],
      error_message: `none of the input directories exist (${directories})`,
    };
  }

  if (!options.skip_preflight) {
    const report = await wiki.preflight();
    const preflight = options.strict ? report.applyStrict() : report;
    if (preflight.errors.length > 0 || !preflight.ok) {
      return {
        ok: false,
        page_count: 0,
        asset_count: 0,
        written_paths: [],
        preflight,
      };
    }
  }

  if (cliFlags()?.warned)
    return failedBuild("Strict build stopped because of warnings.");
  if (renderPending) {
    const rendered = await wiki.render(null, {
      cache: options.disk_cache ?? false,
    });
    if (rendered.error_count)
      return failedBuild(rendered.render_errors.join("\n"));
  }
  const baseUrl = options.base_url ?? config.site.base_url;
  const urlStyle = options.url_style ?? config.site.url_style;
  const published = options.public_only ? publicConfig(config) : config;
  const site = buildSite(published, baseUrl, urlStyle);
  if (options.public_only) {
    const leaks = [
      ...visibilityErrors(config),
      ...publicLeaks(site, baseUrl, urlStyle),
    ];
    if (leaks.length > 0) {
      return {
        ok: false,
        page_count: 0,
        asset_count: 0,
        written_paths: [],
        error_message: `public build refused:\n  ${leaks.join("\n  ")}`,
      };
    }
  }
  const outputDir = resolve(options.output_dir);
  const pageOutputDir = resolve(outputSubdirectory(outputDir, baseUrl));
  const manifest = [
    ...buildPageManifest(published, pageOutputDir, baseUrl, urlStyle),
    ...buildAssetManifest(published, pageOutputDir, baseUrl),
  ];
  const collisions = detectOutputCollisions(manifest);
  if (collisions.length > 0) {
    return {
      ok: false,
      page_count: 0,
      asset_count: 0,
      written_paths: [],
      preflight: new AuditReport({
        ok: false,
        errors: collisions.map((message) => ({
          code: "output_collision",
          message,
          severity: "error" as const,
        })),
      }),
    };
  }

  validateOutputDir(pageOutputDir, wiki);
  if (options.dry_run) {
    const paths = manifest.map((entry) =>
      relativeOutputPath(entry.output_path, outputDir),
    );
    if (!site.pages.some((page) => page.file_slug === ""))
      paths.unshift(
        relativeOutputPath(join(pageOutputDir, "index.html"), outputDir),
      );
    return {
      ok: true,
      page_count: site.pages.length,
      asset_count: iterAssetFiles(published).length,
      written_paths: [],
      planned_paths: paths,
    };
  }
  if (pathExists(pageOutputDir)) {
    sys.removeSync(pageOutputDir, { recursive: true });
  }
  sys.mkdirSync(pageOutputDir, { recursive: true });

  const defaultLayout =
    config.site.layout !== null && isFile(config.site.layout)
      ? config.site.layout
      : null;
  const writtenPaths: string[] = [];
  if (!site.pages.some((page) => page.file_slug === "")) {
    const indexPath = join(pageOutputDir, "index.html");
    sys.writeTextFileSync(
      indexPath,
      buildIndexHtml(site, baseUrl, urlStyle, defaultLayout),
    );
    writtenPaths.push(relativeOutputPath(indexPath, outputDir));
  }

  for (const page of site.pages) {
    const outputPath = pageOutputPath(pageOutputDir, page.file_slug, urlStyle);
    sys.mkdirSync(dirname(outputPath), { recursive: true });
    sys.writeTextFileSync(
      outputPath,
      buildPageHtml(page, baseUrl, defaultLayout),
    );
    writtenPaths.push(relativeOutputPath(outputPath, outputDir));
  }

  const assetEntries = buildAssetManifest(published, pageOutputDir, baseUrl);
  for (const entry of assetEntries) {
    sys.mkdirSync(dirname(entry.output_path), { recursive: true });
    if (entry.source !== null) {
      sys.copyFileSync(entry.source, entry.output_path);
    }
    writtenPaths.push(relativeOutputPath(entry.output_path, outputDir));
  }

  return {
    ok: true,
    page_count: site.pages.length,
    asset_count: iterAssetFiles(published).length,
    written_paths: writtenPaths,
  };
}

import path from "node:path";
import { AIClient } from "../ai/client.js";
import { captureSite } from "../capture/index.js";
import { normalizeUrl } from "../capture/net.js";
import type { CapturedSite } from "../capture/types.js";
import { saveVersion } from "../edit/edit.js";
import { installInBackground } from "../generate/build.js";
import { estimateCost, type GenerateResult, generateSite } from "../generate/pipeline.js";
import { writeReport } from "../generate/report.js";
import { browserPath, installChromiumInBackground } from "./browser.js";
import { type Config, loadConfig } from "./config.js";
import { SiteConverterError } from "./errors.js";
import { createProjectFromTemplate, type Project } from "./project.js";

export type CostEstimate = ReturnType<typeof estimateCost>;

/** Progress events emitted by convertSite(). UIs (CLI, desktop app, tests) render them as they like. */
export type ConversionEvent =
  | { type: "status"; message: string }
  | { type: "warning"; message: string }
  | { type: "captured"; pages: number; withScreenshots: number; platform: string; pageBuilder?: string; skipped: number }
  | { type: "plan"; estimate: CostEstimate; provider: string; model: string }
  | { type: "built"; result: GenerateResult; reportPath: string };

export interface ConvertSiteOptions {
  url: string;
  /** Output folder for the new website project */
  outDir: string;
  /** Defaults to the user's saved config */
  config?: Config;
  maxPages?: number;
  onEvent?: (e: ConversionEvent) => void;
  /** Called with the cost estimate before any AI spending. Return false to stop. Default: continue. */
  confirmPlan?: (estimate: CostEstimate) => Promise<boolean> | boolean;
  /** Keep the live-reload preview server running (returned in result.generate.preview). */
  keepPreview?: boolean;
}

export interface ConvertSiteResult {
  project: Project;
  site: CapturedSite;
  generate?: GenerateResult;
  reportPath?: string;
  /** true when the user stopped at the plan step */
  stopped?: boolean;
}

/**
 * The whole conversion without any UI: capture → estimate → generate → report → first version.
 * @example
 * const r = await convertSite({ url: "https://example.com", outDir: "./example-site", onEvent: console.log });
 */
export async function convertSite(opts: ConvertSiteOptions): Promise<ConvertSiteResult> {
  const cfg = opts.config ?? loadConfig();
  const emit = opts.onEvent ?? (() => {});
  const status = (message: string) => emit({ type: "status", message });
  const start = normalizeUrl(opts.url);
  const outDir = path.resolve(opts.outDir);

  // project + background work (npm install for the site, browser download if needed)
  const project = createProjectFromTemplate(outDir);
  project.saveState({ version: 1, sourceUrl: start, createdAt: new Date().toISOString(), step: "created" });
  const install = installInBackground(project);
  let browserReady: Promise<boolean> = Promise.resolve(true);
  if (!browserPath()) {
    status("No Chrome or Edge found: downloading a browser (one time)…");
    browserReady = installChromiumInBackground((l) => status(`Downloading browser… ${l.slice(0, 60)}`));
  }
  if (!(await browserReady))
    throw new SiteConverterError("NO_BROWSER", "Could not get a browser for screenshots.", "Install Google Chrome or Microsoft Edge and try again.");

  // capture
  let site: CapturedSite;
  try {
    site = await captureSite({ url: start, workDir: project.work, maxPages: opts.maxPages ?? cfg.maxPages, onStatus: status });
  } catch (e) {
    throw new SiteConverterError(
      "CAPTURE_FAILED",
      `Could not read ${start}: ${(e as Error).message}`,
      "Check the address, your internet connection, and that the site is public.",
    );
  }
  project.saveState({ step: "captured" });
  emit({
    type: "captured",
    pages: site.pages.length,
    withScreenshots: site.pages.filter((p) => p.shots?.desktop).length,
    platform: site.platform.name,
    pageBuilder: site.platform.pageBuilder,
    skipped: site.skipped.length,
  });
  for (const w of site.warnings) emit({ type: "warning", message: w });

  // plan + confirmation before spending money
  const ai = new AIClient(cfg, project.work);
  const estimate = estimateCost(site, ai, cfg.maxFixRounds);
  emit({ type: "plan", estimate, provider: ai.provider, model: ai.model });
  if (opts.confirmPlan && !(await opts.confirmPlan(estimate))) return { project, site, stopped: true };

  // generate
  const inst = await install;
  if (!inst.ok) throw new SiteConverterError("NPM_INSTALL_FAILED", "Installing the site's build tools failed (npm install).", inst.output.slice(-1500));
  const result = await generateSite({ project, site, cfg, ai, onStatus: status, keepPreview: opts.keepPreview });
  if (!result.ok) throw new SiteConverterError("BUILD_FAILED", "The website could not be built.", (result.buildOutput || "").slice(-2500));
  await saveVersion(project, "Initial conversion");
  const reportPath = writeReport(project, site, result);
  for (const w of result.warnings.filter((w) => !site.warnings.includes(w))) emit({ type: "warning", message: w });
  emit({ type: "built", result, reportPath });
  return { project, site, generate: result, reportPath };
}

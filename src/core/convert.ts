import fs from "node:fs";
import path from "node:path";
import { type AgentSet, loadAgents } from "../agents/index.js";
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
import { siteNodeRange, siteRuntime } from "./toolchain.js";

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
  /** Pages to capture with screenshots (0 = all) */
  maxPages?: number;
  /** Click depth from the homepage (0 = unlimited) */
  maxDepth?: number;
  onEvent?: (e: ConversionEvent) => void;
  /** Called with the cost estimate before any AI spending. Return false to stop. Default: continue. */
  confirmPlan?: (estimate: CostEstimate) => Promise<boolean> | boolean;
  /** Keep the live-reload preview server running (returned in result.generate.preview). */
  keepPreview?: boolean;
  /** Reuse identical earlier AI answers (default true). */
  aiCache?: boolean;
  /** Agents to use (default: agents/*.md with user/project overrides). */
  agents?: AgentSet;
  /**
   * Reuse the capture saved in the project folder (no new crawl, same screenshots) when it is from the same site.
   * With the AI answer cache, a rebuild after a crash or a stop at the cost cap costs only the missing calls.
   */
  reuseCapture?: boolean;
}

export interface ConvertSiteResult {
  project: Project;
  site: CapturedSite;
  generate?: GenerateResult;
  reportPath?: string;
  /** true when the user stopped at the plan step */
  stopped?: boolean;
}

/** The capture saved by an earlier run in this folder, if it is from the same site and its screenshots still exist. */
export function loadSavedCapture(project: Project, url: string): CapturedSite | undefined {
  try {
    const site = JSON.parse(fs.readFileSync(project.capturePath, "utf8")) as CapturedSite;
    if (new URL(site.url).host !== new URL(url).host) return undefined;
    const shots = site.pages.flatMap((p) => [p.shots?.desktop, p.shots?.mobile]).filter((x) => !!x);
    if (shots.some((sh) => !fs.existsSync(sh!.thumb) || sh!.tiles.some((t) => !fs.existsSync(t)))) return undefined;
    return site;
  } catch {
    return undefined;
  }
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
  // the Node that builds websites (the computer's, or a private copy when it is too old): before anything else
  try {
    await siteRuntime(status);
  } catch (e) {
    throw new SiteConverterError(
      "NODE_RUNTIME",
      `The website builder needs Node.js ${siteNodeRange()}: ${(e as Error).message}`,
      "Install the current Node.js LTS from https://nodejs.org, or run `doctor --fix`.",
    );
  }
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

  // capture (or reuse the saved one)
  let site: CapturedSite;
  const saved = opts.reuseCapture ? loadSavedCapture(project, start) : undefined;
  try {
    if (saved) status("Using the saved capture (no new crawl)…");
    site =
      saved ??
      (await captureSite({
        url: start,
        workDir: project.work,
        maxPages: opts.maxPages ?? cfg.maxPages,
        maxDepth: opts.maxDepth ?? cfg.maxDepth,
        onStatus: status,
      }));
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
  const ai = new AIClient(cfg, project.work, { cache: opts.aiCache });
  const agents = opts.agents ?? loadAgents(project.dir);
  if (!ai.isMock) for (const a of Object.values(agents)) for (const w of a.warnings) emit({ type: "warning", message: `Agent ${a.id}: ${w}` });
  const estimate = estimateCost(site, ai, cfg.maxFixRounds, agents);
  if (!ai.isMock) for (const w of estimate.routeWarnings) emit({ type: "warning", message: w });
  emit({ type: "plan", estimate, provider: ai.provider, model: ai.model });
  if (opts.confirmPlan && !(await opts.confirmPlan(estimate))) return { project, site, stopped: true };

  // generate
  const inst = await install;
  if (!inst.ok) throw new SiteConverterError("NPM_INSTALL_FAILED", "Installing the site's build tools failed (npm install).", inst.output.slice(-1500));
  const result = await generateSite({ project, site, cfg, ai, agents, onStatus: status, keepPreview: opts.keepPreview });
  if (!result.ok) throw new SiteConverterError("BUILD_FAILED", "The website could not be built.", (result.buildOutput || "").slice(-2500));
  await saveVersion(project, "Initial conversion");
  const reportPath = writeReport(project, site, result);
  for (const w of result.warnings.filter((w) => !site.warnings.includes(w))) emit({ type: "warning", message: w });
  emit({ type: "built", result, reportPath });
  return { project, site, generate: result, reportPath };
}

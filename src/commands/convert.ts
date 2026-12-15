import fs from "node:fs";
import path from "node:path";
import * as p from "@clack/prompts";
import open from "open";
import { type Config, type ProviderId, loadConfig, hasConfig, resolveApiKey } from "../core/config.js";
import { createProjectFromTemplate, Project } from "../core/project.js";
import { browserPath, installChromiumInBackground } from "../core/browser.js";
import { AIClient } from "../ai/client.js";
import { providerInfo, modelFor } from "../ai/providers.js";
import { captureSite } from "../capture/index.js";
import { normalizeUrl } from "../capture/net.js";
import { installInBackground } from "../generate/build.js";
import { estimateCost, generateSite } from "../generate/pipeline.js";
import { writeReport } from "../generate/report.js";
import { saveVersion } from "../edit/edit.js";
import { setupCommand } from "./setup.js";
import { reviewLoop } from "./review.js";
import { c } from "../ui/theme.js";
import { bail, spinner } from "../ui/prompt.js";

export interface ConvertOptions {
  out?: string;
  maxPages?: number;
  provider?: ProviderId;
  yes?: boolean;
  open?: boolean;
  review?: boolean;
}


export async function convertCommand(urlArg: string | undefined, opts: ConvertOptions = {}): Promise<number> {
  // 1) settings
  let cfg: Config = loadConfig();
  if (!hasConfig() && !opts.provider) {
    p.log.info("First run: let's connect an AI provider.");
    cfg = await setupCommand({ quick: true });
  }
  if (opts.provider) cfg.provider = opts.provider;
  const info = providerInfo(cfg.provider);
  if (info.needsKey && !resolveApiKey(cfg, cfg.provider)) {
    p.log.warn(`No API key for ${info.label}.`);
    cfg = await setupCommand({ quick: true });
  }

  // 2) what to convert
  const url = urlArg || bail(await p.text({
    message: "Website address to convert",
    placeholder: "https://www.example.com",
    validate: (v) => { try { normalizeUrl(v || ""); return undefined; } catch { return "Enter a valid web address"; } },
  }));
  const start = normalizeUrl(url);
  const host = new URL(start).host.replace(/^www\./, "");
  const defaultOut = path.resolve(process.cwd(), `${host.replace(/[^a-z0-9.-]/gi, "-")}-site`);
  const out = path.resolve(opts.out || (opts.yes ? defaultOut : bail(await p.text({ message: "Save the new website in folder", initialValue: defaultOut }))));
  if (fs.existsSync(path.join(out, "src", "data", "site.json")) && !opts.yes) {
    const again = bail(await p.select({
      message: "That folder already has a converted website.",
      options: [{ value: "review", label: "Open it (review / edit / deploy)" }, { value: "redo", label: "Convert again (overwrites the pages)" }, { value: "cancel", label: "Cancel" }],
    }));
    if (again === "cancel") return 0;
    if (again === "review") { await reviewLoop(new Project(out), cfg); return 0; }
  }
  if (!opts.yes) {
    const ok = bail(await p.confirm({ message: `I own ${c.bold(host)} or have the owner's permission to copy it.`, initialValue: true }));
    if (!ok) { p.cancel("Only convert websites you own or have permission for."); return 1; }
  }
  const maxPages = opts.maxPages || cfg.maxPages;

  // 3) project + background work (npm install, browser)
  const project = createProjectFromTemplate(out);
  project.saveState({ version: 1, sourceUrl: start, createdAt: new Date().toISOString(), step: "created" });
  const install = installInBackground(project);
  let browserReady: Promise<boolean> = Promise.resolve(true);
  if (!browserPath()) {
    p.log.info("No Chrome or Edge found: downloading a browser in the background (one time).");
    browserReady = installChromiumInBackground();
  }

  // 4) capture
  const s = spinner();
  s.start("Waiting for the browser…");
  if (!(await browserReady)) { s.error("Could not get a browser. Install Google Chrome and try again."); return 1; }
  s.message(`Reading ${host}…`);
  let site;
  try {
    site = await captureSite({ url: start, workDir: project.work, maxPages, onStatus: (m) => s.message(m) });
  } catch (e: any) {
    s.error("Could not read the website");
    p.log.error(String(e?.message || e));
    return 1;
  }
  const shots = site.pages.filter((pg) => pg.shots?.desktop).length;
  s.stop(`Captured ${c.bold(String(site.pages.length))} pages (${shots} with screenshots) · ${site.platform.name}${site.platform.pageBuilder ? ` + ${site.platform.pageBuilder}` : ""}`);
  project.saveState({ step: "captured" });
  if (site.skipped.length) p.log.warn(`${site.skipped.length} items skipped (private, errors or redirects): see the report.`);
  site.warnings.forEach((w) => p.log.warn(w));

  // 5) cost estimate + confirmation
  const ai = new AIClient(cfg, project.work);
  const est = estimateCost(site, ai, cfg.maxFixRounds);
  const estLine = ai.isMock
    ? "No AI: free."
    : `${est.aiPages} pages designed by AI from screenshots, ${est.otherPages} filled from their content.\n` +
      `Estimated AI use: ~${Math.round(est.inputTokens / 1000)}k input + ~${Math.round(est.outputTokens / 1000)}k output tokens` +
      (est.usd != null ? ` ≈ ${c.bold("$" + est.usd.toFixed(2))} (worst case, cap $${cfg.costCapUsd})` : " (price unknown for this model)");
  p.note(`${info.label} · ${modelFor(cfg)}\n${estLine}`, "Plan");
  if (!opts.yes && !ai.isMock) {
    const go = bail(await p.confirm({ message: "Build the new website?", initialValue: true }));
    if (!go) { p.cancel("Stopped. Captured data is saved in the project folder."); return 0; }
  }

  // 6) generate
  s.start("Building the new website…");
  const inst = await install;
  if (!inst.ok) { s.error("Installing the site's build tools failed (npm install)."); p.log.error(inst.output.slice(-1500)); return 1; }
  const res = await generateSite({ project, site, cfg, ai, onStatus: (m) => s.message(m), keepPreview: opts.review !== false });
  if (!res.ok) {
    s.error("The website could not be built.");
    p.log.error((res.buildOutput || "").slice(-2500));
    return 1;
  }
  s.stop(c.ok("Website built ✓"));
  await saveVersion(project, "Initial conversion");
  const report = writeReport(project, site, res);

  const visual = res.pages.filter((r) => r.mode !== "content");
  const lines = visual.map((r) => `${r.path.padEnd(28)} ${r.mode.padEnd(5)} desktop ${String(r.desktop ?? "–").padStart(3)}%  mobile ${String(r.mobile ?? "–").padStart(3)}%  content ${String(r.contentKept ?? "–").padStart(3)}%`);
  const content = res.pages.length - visual.length;
  p.note([...lines, content ? c.dim(`+ ${content} pages/posts filled from their own content`) : "", "", `AI cost: ${c.usd(res.costUsd)} ${c.dim(`(${res.tokens.input.toLocaleString()} in / ${res.tokens.output.toLocaleString()} out tokens)`)}`, `Report: ${c.dim(report)}`].filter((x) => x !== undefined).join("\n"), "Result");
  res.warnings.filter((w) => !site.warnings.includes(w)).forEach((w) => p.log.warn(w));

  if (opts.review === false) { await res.preview?.close(); return 0; }
  await reviewLoop(project, cfg, res.preview, { openBrowser: opts.open !== false });
  return 0;
}

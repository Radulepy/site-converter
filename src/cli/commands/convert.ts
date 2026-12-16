import fs from "node:fs";
import path from "node:path";
import * as p from "@clack/prompts";
import { providerInfo, resolveApiKey } from "../../ai/registry.js";
import { normalizeUrl } from "../../capture/net.js";
import { formatBytes } from "../../capture/weight.js";
import { type Config, hasConfig, loadConfig } from "../../core/config.js";
import { type ConversionEvent, convertSite } from "../../core/convert.js";
import { isSiteConverterError } from "../../core/errors.js";
import { Project } from "../../core/project.js";
import { ensureOutputFolders, siteFolderName, websitesDir } from "../../core/workspace.js";
import type { PageResult } from "../../generate/pipeline.js";
import { bail, spinner } from "../ui/prompt.js";
import { printBugReport } from "../ui/support.js";
import { c } from "../ui/theme.js";
import { reviewLoop } from "./review.js";
import { setupCommand } from "./setup.js";

export interface ConvertOptions {
  out?: string;
  maxPages?: number;
  maxDepth?: number;
  provider?: string;
  yes?: boolean;
  open?: boolean;
  review?: boolean;
  /** false = don't reuse earlier AI answers (--no-cache) */
  cache?: boolean;
  /** Reuse the saved capture in the output folder (no new crawl) */
  resume?: boolean;
  /** Print events as JSON lines (automation); implies --yes --no-review */
  json?: boolean;
}

/** Short speed/privacy lines for the homepage (full table in the report). */
function speedLines(pages: PageResult[]): string[] {
  const p = pages.find((x) => x.path === "/" && x.weightBefore?.bytes && x.weightAfter) ?? pages.find((x) => x.weightBefore?.bytes && x.weightAfter);
  if (!p?.weightBefore || !p.weightAfter) return [];
  const a = p.weightBefore,
    b = p.weightAfter;
  const pct = Math.round((1 - b.bytes / a.bytes) * 100);
  const lines = [
    `${c.dim("Speed")}   ${p.path === "/" ? "homepage" : p.path} ${formatBytes(a.bytes)} → ${formatBytes(b.bytes)} (${pct >= 0 ? "−" : "+"}${Math.abs(pct)}%), ${a.requests} → ${b.requests} requests`,
  ];
  if (a.thirdParties.length) lines.push(`${c.dim("Privacy")} contacted ${a.thirdParties.length} other companies before, ${b.thirdParties.length} now`);
  return lines;
}

/** Machine-readable mode: one JSON object per line on stdout, no prompts, exit code = success. */
async function convertJson(url: string, opts: ConvertOptions, cfg: Config): Promise<number> {
  const out = (o: unknown) => process.stdout.write(`${JSON.stringify(o)}\n`);
  ensureOutputFolders(cfg);
  try {
    const r = await convertSite({
      url,
      outDir: path.resolve(opts.out || path.join(websitesDir(cfg), siteFolderName(normalizeUrl(url)))),
      config: cfg,
      maxPages: opts.maxPages,
      maxDepth: opts.maxDepth,
      aiCache: opts.cache !== false,
      reuseCapture: opts.resume,
      onEvent: (e) => out(e.type === "built" ? { ...e, result: { ...e.result, preview: undefined } } : e),
    });
    out({ type: "done", ok: true, project: r.project.dir, report: r.reportPath });
    return 0;
  } catch (e) {
    out({
      type: "done",
      ok: false,
      code: isSiteConverterError(e) ? e.code : "UNEXPECTED",
      message: (e as Error).message,
      hint: isSiteConverterError(e) ? e.hint : undefined,
    });
    return 1;
  }
}

export async function convertCommand(urlArg: string | undefined, opts: ConvertOptions = {}): Promise<number> {
  if (opts.json) {
    if (!urlArg) throw new Error("--json needs the website address: convert <url> --json");
    const cfg = loadConfig();
    if (opts.provider) cfg.provider = opts.provider;
    return convertJson(urlArg, opts, cfg);
  }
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

  // 2) what to convert, where
  const url =
    urlArg ||
    bail(
      await p.text({
        message: "Website address to convert",
        placeholder: "https://www.example.com",
        validate: (v) => {
          try {
            normalizeUrl(v || "");
            return undefined;
          } catch {
            return "Enter a valid web address";
          }
        },
      }),
    );
  const host = new URL(normalizeUrl(url)).host.replace(/^www\./, "");
  // every website goes into the dedicated folder: <Documents>/Site Converter/websites/<site>
  ensureOutputFolders(cfg);
  const defaultOut = path.join(websitesDir(cfg), siteFolderName(normalizeUrl(url)));
  const out = path.resolve(opts.out || (opts.yes ? defaultOut : bail(await p.text({ message: "Save the new website in folder", initialValue: defaultOut }))));
  let resume = !!opts.resume;
  const hasSite = fs.existsSync(path.join(out, "src", "data", "site.json"));
  const hasCapture = fs.existsSync(new Project(out).capturePath);
  if ((hasSite || hasCapture) && !opts.yes && !opts.resume) {
    const again = bail(
      await p.select({
        message: hasSite ? "That folder already has a converted website." : "That folder has an unfinished conversion.",
        options: [
          ...(hasSite ? [{ value: "review", label: "Open it (review / edit / deploy)" }] : []),
          ...(hasCapture ? [{ value: "resume", label: "Rebuild from the saved capture", hint: "no new crawl; earlier AI answers are reused for free" }] : []),
          { value: "redo", label: "Convert again from the live site", hint: "overwrites the pages" },
          { value: "cancel", label: "Cancel" },
        ],
      }),
    );
    if (again === "cancel") return 0;
    if (again === "review") {
      await reviewLoop(new Project(out), cfg);
      return 0;
    }
    resume = again === "resume";
  }
  if (!opts.yes) {
    const ok = bail(await p.confirm({ message: `I own ${c.bold(host)} or have the owner's permission to copy it.`, initialValue: true }));
    if (!ok) {
      p.cancel("Only convert websites you own or have permission for.");
      return 1;
    }
  }

  // 3) run the engine, rendering its events
  const s = spinner();
  s.start(`Reading ${host}…`);
  const onEvent = (e: ConversionEvent) => {
    switch (e.type) {
      case "status":
        s.message(e.message);
        break;
      case "warning":
        p.log.warn(e.message);
        break;
      case "captured":
        s.stop(
          `Captured ${c.bold(String(e.pages))} pages (${e.withScreenshots} with screenshots) · ${e.platform}${e.pageBuilder ? ` + ${e.pageBuilder}` : ""}`,
        );
        if (e.skipped) p.log.warn(`${e.skipped} items skipped (private, errors or redirects): see the report.`);
        break;
      case "plan": {
        const est = e.estimate;
        if (est.usd === 0) {
          p.note(`${providerInfo(e.provider).label}\nNo AI costs.`, "Plan");
          break;
        }
        // agents may be routed to different models (agents/*.md): show each one's share
        const models = new Set(est.breakdown.map((b) => `${b.provider}/${b.model}`));
        const head =
          models.size > 1
            ? `${est.breakdown.map((b) => `${b.name.padEnd(15)} ${providerInfo(b.provider).label} · ${b.model}  ${b.usd != null ? c.usd(b.usd) : "price unknown"}`).join("\n")}\n`
            : `${providerInfo(e.provider).label} · ${e.model}\n`;
        p.note(
          head +
            `${est.aiPages} pages designed by AI from screenshots, ${est.otherPages} filled from their content.\n` +
            `Estimated AI use: ~${Math.round(est.inputTokens / 1000)}k input + ~${Math.round(est.outputTokens / 1000)}k output tokens` +
            (est.usd != null ? ` ≈ ${c.bold(`$${est.usd.toFixed(2)}`)} (worst case, cap $${cfg.costCapUsd})` : " (price unknown for this model)"),
          "Plan",
        );
        break;
      }
      case "built":
        break;
    }
  };

  try {
    const r = await convertSite({
      url,
      outDir: out,
      config: cfg,
      maxPages: opts.maxPages,
      maxDepth: opts.maxDepth,
      onEvent,
      keepPreview: opts.review !== false,
      aiCache: opts.cache !== false,
      reuseCapture: resume,
      confirmPlan: async (est) => {
        if (opts.yes || est.usd === 0) {
          s.start("Building the new website…");
          return true;
        }
        const go = bail(await p.confirm({ message: "Build the new website?", initialValue: true }));
        if (go) s.start("Building the new website…");
        return go;
      },
    });
    if (r.stopped || !r.generate) {
      p.cancel("Stopped. Captured data is saved in the project folder.");
      return 0;
    }
    s.stop(c.ok("Website built ✓"));
    const res = r.generate;
    const visual = res.pages.filter((x) => x.mode !== "content");
    const lines = visual.map(
      (x) =>
        `${x.path.padEnd(28)} ${x.mode.padEnd(5)} desktop ${String(x.desktop ?? "–").padStart(3)}%  mobile ${String(x.mobile ?? "–").padStart(3)}%  content ${String(x.contentKept ?? "–").padStart(3)}%`,
    );
    const content = res.pages.length - visual.length;
    p.note(
      [
        ...lines,
        content ? c.dim(`+ ${content} pages/posts filled from their own content`) : "",
        "",
        ...speedLines(visual),
        res.images?.optimized
          ? `${c.dim("Images")} ${res.images.optimized} optimized: ${formatBytes(res.images.bytesBefore)} → ${formatBytes(res.images.bytesAfter)}`
          : "",
        res.audit
          ? `${c.dim("SEO")}    ${res.audit.pages} pages checked · ${res.audit.issues.length} notes · ${res.audit.brokenLinks.length} broken links${res.audit.brokenAnchors.length ? ` · ${res.audit.brokenAnchors.length} broken #anchors` : ""}`
          : "",
        res.graph
          ? `${c.dim("Map")}    ${res.graph.stats.pages} pages, ${res.graph.stats.links} links, deepest ${res.graph.stats.maxDepth} clicks${res.links?.checked ? ` · ${Math.round((res.links.kept / res.links.checked) * 100)}% of links kept` : ""}${res.graph.onePage ? " · one-page site" : ""}`
          : "",
        res.legal && (res.legal.pages.length || res.legal.footer.lines)
          ? `${c.dim("Legal")}  ${res.legal.pages.filter((x) => x.kept === x.sentences).length}/${res.legal.pages.length} legal pages word for word${res.legal.footer.lines ? ` · footer ${res.legal.footer.kept}/${res.legal.footer.lines} lines` : ""}${res.legal.notes.length ? ` · ${res.legal.notes.length} notes for your lawyer` : ""}`
          : "",
        res.responsive
          ? `${c.dim("Mobile")} ${res.responsive.pagesChecked} pages at ${res.responsive.widths.join("/")} px: ${res.responsive.overflow320.length} too wide, ${res.responsive.smallTargets.reduce((a, b) => a + b.count, 0)} small tap targets${res.responsive.original.overflow.length || res.responsive.original.smallTargets ? ` (original: ${res.responsive.original.overflow.length} too wide, ${res.responsive.original.smallTargets} small targets)` : ""}`
          : "",
        `AI cost: ${c.usd(res.costUsd)} ${c.dim(`(${res.tokens.input.toLocaleString()} in / ${res.tokens.output.toLocaleString()} out tokens${res.totalCostUsd > res.costUsd + 0.005 ? `; ${c.usd(res.totalCostUsd)} in total for this website` : ""})`)}`,
        `Report: ${c.dim(r.reportPath ?? "")}`,
      ].join("\n"),
      "Result",
    );
    if (opts.review === false) {
      await res.preview?.close();
      return 0;
    }
    await reviewLoop(r.project, cfg, res.preview, { openBrowser: opts.open !== false });
    return 0;
  } catch (e) {
    s.error(isSiteConverterError(e) ? e.message : "Conversion failed");
    if (isSiteConverterError(e)) {
      if (e.hint) p.log.info(e.hint);
    } else {
      p.log.error(String((e as Error)?.message || e));
      printBugReport(e, { provider: `${cfg.provider} / ${cfg.providers[cfg.provider]?.model ?? "default"}` });
    }
    return 1;
  }
}

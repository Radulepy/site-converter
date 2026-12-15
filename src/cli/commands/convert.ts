import fs from "node:fs";
import path from "node:path";
import * as p from "@clack/prompts";
import { modelFor, providerInfo, resolveApiKey } from "../../ai/registry.js";
import { normalizeUrl } from "../../capture/net.js";
import { type Config, hasConfig, loadConfig } from "../../core/config.js";
import { type ConversionEvent, convertSite } from "../../core/convert.js";
import { isSiteConverterError } from "../../core/errors.js";
import { Project } from "../../core/project.js";
import { bail, spinner } from "../ui/prompt.js";
import { c } from "../ui/theme.js";
import { reviewLoop } from "./review.js";
import { setupCommand } from "./setup.js";

export interface ConvertOptions {
  out?: string;
  maxPages?: number;
  provider?: string;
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
  const defaultOut = path.resolve(process.cwd(), `${host.replace(/[^a-z0-9.-]/gi, "-")}-site`);
  const out = path.resolve(opts.out || (opts.yes ? defaultOut : bail(await p.text({ message: "Save the new website in folder", initialValue: defaultOut }))));
  if (fs.existsSync(path.join(out, "src", "data", "site.json")) && !opts.yes) {
    const again = bail(
      await p.select({
        message: "That folder already has a converted website.",
        options: [
          { value: "review", label: "Open it (review / edit / deploy)" },
          { value: "redo", label: "Convert again (overwrites the pages)" },
          { value: "cancel", label: "Cancel" },
        ],
      }),
    );
    if (again === "cancel") return 0;
    if (again === "review") {
      await reviewLoop(new Project(out), cfg);
      return 0;
    }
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
        const line =
          est.usd === 0
            ? "No AI costs."
            : `${est.aiPages} pages designed by AI from screenshots, ${est.otherPages} filled from their content.\n` +
              `Estimated AI use: ~${Math.round(est.inputTokens / 1000)}k input + ~${Math.round(est.outputTokens / 1000)}k output tokens` +
              (est.usd != null ? ` ≈ ${c.bold(`$${est.usd.toFixed(2)}`)} (worst case, cap $${cfg.costCapUsd})` : " (price unknown for this model)");
        p.note(`${providerInfo(e.provider).label} · ${modelFor(cfg)}\n${line}`, "Plan");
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
      onEvent,
      keepPreview: opts.review !== false,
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
        `AI cost: ${c.usd(res.costUsd)} ${c.dim(`(${res.tokens.input.toLocaleString()} in / ${res.tokens.output.toLocaleString()} out tokens)`)}`,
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
    } else p.log.error(String((e as Error)?.stack || e));
    return 1;
  }
}

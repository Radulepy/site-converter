import fs from "node:fs";
import path from "node:path";
import { type AIClient, type AIImage, CostCapError, estimateImageTokens } from "../ai/client.js";
import { DESKTOP, inBrowser, MOBILE, takeShots } from "../capture/index.js";
import type { CapturedPage, CapturedSite, Shot } from "../capture/types.js";
import { launchBrowser } from "../core/browser.js";
import type { Config } from "../core/config.js";
import { similarity } from "../core/image.js";
import type { Project } from "../core/project.js";
import { buildSite, type PreviewServer, startPreview } from "./build.js";
import { buildSiteJson, downloadSiteAssets, pageJsonFromContent, pageJsonFromSpec, writeProjectData } from "./compose.js";
import { systemAnalyze, systemFix, systemPage } from "./prompts.js";
import { rulesSpec } from "./rules.js";
import { type Analysis, AnalysisSchema, FixSchema, type PageSpec, PageSpecSchema } from "./spec.js";
import { type Theme, themeFromTokens } from "./theme.js";

/** Visual match (%) below which AI fix rounds run. Config `matchTarget`, env SITE_CONVERTER_MATCH_TARGET overrides (tests). */
const matchTarget = (cfg: Config) => Number(process.env.SITE_CONVERTER_MATCH_TARGET || cfg.matchTarget || 88);
const MAX_AI_PAGES = 8;

export interface PageResult {
  id: string;
  path: string;
  mode: "ai" | "rules" | "content";
  desktop?: number;
  mobile?: number;
  rounds: number;
  contentKept?: number;
  notes: string[];
}

export interface GenerateResult {
  ok: boolean;
  pages: PageResult[];
  warnings: string[];
  costUsd: number;
  tokens: { input: number; output: number };
  buildOutput?: string;
  preview?: PreviewServer;
}

/** Which pages get a visual (screenshot-guided) build; the rest use their own HTML content. */
export function planVisualPages(site: CapturedSite): CapturedPage[] {
  const withShots = site.pages.filter((p) => p.extract && p.shots?.desktop);
  const visual: CapturedPage[] = [];
  const groups = new Set<string>();
  for (const p of withShots) {
    const needs = p.kind === "home" || p.kind === "contact" || !p.contentHtml || (p.layoutKey || "").startsWith("unique:");
    if (!needs || p.kind === "post" || p.kind === "archive") continue;
    const key = p.contentHtml ? p.id : p.layoutKey || p.id;
    if (p.contentHtml || !groups.has(key) || p.kind === "home") {
      visual.push(p);
      groups.add(key);
    }
  }
  return visual;
}

export function estimateCost(site: CapturedSite, ai: AIClient, maxFixRounds: number) {
  const pages = planVisualPages(site);
  const aiPages = pages.slice(0, MAX_AI_PAGES);
  const imgTokens = (s?: Shot) => (s ? s.tiles.length * estimateImageTokens(s.width, 1100) : 0);
  let input = 4000 + estimateImageTokens(DESKTOP.width, 1100); // analysis
  let output = 2500;
  for (const p of aiPages) {
    const blocksText = (p.extract?.blocks.length || 0) * 40;
    const shotsT = imgTokens(p.shots?.desktop) + (p.shots?.mobile ? estimateImageTokens(MOBILE.width, 1500) : 0);
    input += 3500 + blocksText + shotsT;
    output += 3500;
    input += maxFixRounds * (3500 + blocksText + 2 * imgTokens(p.shots?.desktop) + 3000);
    output += maxFixRounds * 3500;
  }
  return { aiPages: aiPages.length, otherPages: site.pages.length - aiPages.length, inputTokens: input, outputTokens: output, usd: ai.usdFor(input, output) };
}

const readImg = (file: string, width: number, height: number, label?: string): AIImage => ({
  data: fs.readFileSync(file),
  mediaType: "image/jpeg",
  width,
  height,
  label,
});

function tileImages(shot: Shot | undefined, tileH: number, label: string, max = 6): AIImage[] {
  if (!shot) return [];
  return shot.tiles
    .slice(0, max)
    .map((t, i) => readImg(t, shot.width, Math.min(tileH, shot.height - i * tileH), `${label} — slice ${i + 1}/${shot.tiles.length} (y=${i * tileH}px)`));
}

function blocksSummary(p: CapturedPage): string {
  const lines = (p.extract?.blocks || []).map((b) => {
    const pos = `@${b.rect.x},${b.rect.y} ${b.rect.w}x${b.rect.h}`;
    const what =
      b.tag === "image" || b.tag === "bg"
        ? `${b.tag} ${path.basename(b.src || "").slice(0, 60)}${b.alt ? ` alt="${b.alt.slice(0, 60)}"` : ""}`
        : b.tag === "form"
          ? `form fields=[${(b.fields || []).map((f) => `${f.label || f.name}:${f.type}`).join(", ")}] submit="${b.submitLabel || ""}"`
          : b.tag === "button"
            ? `button "${b.text}" → ${b.href || ""}`
            : b.tag === "embed"
              ? `embed ${b.src}`
              : `${b.tag}${b.level ? " h" + b.level : ""} "${(b.text || "").slice(0, 180)}${(b.text || "").length > 180 ? "…" : ""}"`;
    return `${b.id} | s${b.section} | ${what} | ${pos}`;
  });
  return lines.join("\n");
}

function themeVars(theme: Theme): string {
  return JSON.stringify({
    colors: theme.colors,
    fonts: { body: theme.fonts.body, heading: theme.fonts.heading },
    radius: theme.radius,
    buttonRadius: theme.buttonRadius,
    maxWidth: theme.maxWidth,
    baseSize: theme.baseSize,
    headingWeight: theme.headingWeight,
  });
}

const BOILERPLATE =
  /(designed with wordpress|proudly powered by|powered by wordpress|twenty twenty|theme by|^(about|faqs|authors|events|shop|patterns|themes)$)/i;

function analysisFallback(site: CapturedSite): Analysis {
  const t = themeFromTokens(site.tokens);
  const footerLinks = site.footer.links.filter((l) => !BOILERPLATE.test(l.label) && !/wordpress\.org/.test(l.href)).slice(0, 12);
  const phone = /(\+?\d[\d\s/().-]{7,}\d)/.exec(site.footer.text)?.[1];
  const email = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(site.footer.text)?.[0];
  return {
    siteName: site.name,
    description: (site.description || "").slice(0, 300),
    business: { type: "Organization", name: site.name, phone, email },
    nav: site.nav,
    footer: { text: "", links: footerLinks },
    theme: { colors: t.colors, headingWeight: t.headingWeight, radius: t.radius, buttonRadius: t.buttonRadius, maxWidth: t.maxWidth, baseSize: t.baseSize },
  };
}

function contentCoverage(page: CapturedPage, json: unknown): number {
  const texts = (page.extract?.blocks || []).filter((b) => (b.tag === "heading" || b.tag === "text") && (b.text || "").length > 3).map((b) => b.text!);
  if (!texts.length) return 100;
  const hay = JSON.stringify(json)
    .replace(/<[^>]+>/g, " ")
    .replace(/\\[nrt"]/g, " ")
    .replace(/\s+/g, " ")
    .toLowerCase();
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").slice(0, 60);
  const kept = texts.filter((t) => hay.includes(norm(t).replace(/&/g, "&amp;")) || hay.includes(norm(t))).length;
  return Math.round((kept / texts.length) * 100);
}

export async function generateSite(opts: {
  project: Project;
  site: CapturedSite;
  cfg: Config;
  ai: AIClient;
  onStatus?: (msg: string) => void;
  keepPreview?: boolean;
}): Promise<GenerateResult> {
  const { project, site, cfg, ai } = opts;
  const log = opts.onStatus || (() => {});
  const warnings: string[] = [...site.warnings];
  const logDir = path.join(project.work, "ai-log");

  // 1) assets
  log("Downloading images and fonts…");
  const { fontFaces } = await downloadSiteAssets(site, project, log);

  // 2) theme + site analysis
  const theme = themeFromTokens(site.tokens);
  theme.fonts.faces = fontFaces;
  let analysis: Analysis | null = null;
  const home = site.pages.find((p) => p.kind === "home");
  try {
    if (!ai.isMock) {
      log("AI: analysing brand, colours and navigation…");
      const summary = {
        name: site.name,
        description: site.description,
        lang: site.lang,
        platform: site.platform,
        nav: site.nav,
        footerText: site.footer.text,
        footerLinks: site.footer.links,
        computedStyles: { ...site.tokens, fontFaces: undefined },
        startingTheme: theme.colors,
        pages: site.pages.slice(0, 40).map((p) => ({ path: p.path, kind: p.kind, title: p.title })),
      };
      analysis = await ai.json({
        task: "analyze",
        system: systemAnalyze(),
        schema: AnalysisSchema,
        logDir,
        maxOutputTokens: 3000,
        text: `Site data:\n${JSON.stringify(summary)}`,
        images: home?.shots?.desktop
          ? [readImg(home.shots.desktop.tiles[0], DESKTOP.width, Math.min(1100, home.shots.desktop.height), "Homepage, top of page")]
          : [],
      });
    }
  } catch (e: any) {
    if (e instanceof CostCapError) warnings.push(e.message);
    else warnings.push(`AI analysis failed, used built-in rules instead: ${String(e?.message || e).slice(0, 200)}`);
  }
  analysis ||= analysisFallback(site);
  Object.assign(theme.colors, analysis.theme.colors);
  for (const k of ["headingWeight", "radius", "buttonRadius", "maxWidth", "baseSize", "customCss"] as const) {
    if (analysis.theme[k]) (theme as any)[k] = analysis.theme[k];
  }

  // 3) page specs
  const visual = planVisualPages(site);
  const specs = new Map<string, { spec: PageSpec; mode: "ai" | "rules" }>();
  const results = new Map<string, PageResult>();
  let aiUsed = 0;
  for (const p of visual) {
    const res: PageResult = { id: p.id, path: p.path, mode: "rules", rounds: 0, notes: [] };
    results.set(p.id, res);
    let spec: PageSpec | null = null;
    if (!ai.isMock && aiUsed < MAX_AI_PAGES) {
      try {
        log(`AI: designing ${p.path} from screenshots…`);
        spec = await ai.json({
          task: `page ${p.id}`,
          system: systemPage(),
          schema: PageSpecSchema,
          logDir,
          maxOutputTokens: 9000,
          text: [
            `Page: ${p.path} (id "${p.id}", kind ${p.kind}, title "${p.title}")`,
            `Theme already applied: ${themeVars(theme)}`,
            `Content blocks (id | section | content | position@x,y size):`,
            blocksSummary(p),
          ].join("\n\n"),
          images: [...tileImages(p.shots?.desktop, 1100, "ORIGINAL desktop"), ...tileImages(p.shots?.mobile, 1500, "ORIGINAL mobile", 1)],
        });
        aiUsed++;
        if (spec) res.mode = "ai";
      } catch (e: any) {
        if (e instanceof CostCapError) warnings.push(e.message);
        else res.notes.push(`AI page design failed, used rules: ${String(e?.message || e).slice(0, 160)}`);
      }
    }
    specs.set(p.id, { spec: spec || rulesSpec(p), mode: spec ? "ai" : "rules" });
  }

  // 4) compose all pages
  const compose = () => {
    const out: any[] = [];
    for (const p of site.pages) {
      const s = specs.get(p.id);
      if (s) {
        const problems: string[] = [];
        const json = pageJsonFromSpec(site, p, s.spec, problems);
        const r = results.get(p.id)!;
        if (problems.length) r.notes.push(...[...new Set(problems)].slice(0, 5));
        r.contentKept = contentCoverage(p, json);
        out.push(json);
      } else {
        out.push(pageJsonFromContent(site, p));
        if (!results.has(p.id)) results.set(p.id, { id: p.id, path: p.path, mode: "content", rounds: 0, notes: [] });
      }
    }
    // one page per path
    const seen = new Set<string>();
    return out.filter((j) => {
      if (seen.has(j.path)) return false;
      seen.add(j.path);
      return true;
    });
  };
  const siteJson = buildSiteJson(site, theme, analysis);
  writeProjectData(project, siteJson, compose());

  // 5) build + compare + fix
  log("Building the website…");
  let build = await buildSite(project, (l) => log(`Building… ${l.slice(0, 70)}`));
  if (!build.ok) {
    return {
      ok: false,
      pages: [...results.values()],
      warnings: [...warnings, "Build failed. See details below."],
      costUsd: ai.spentUsd(),
      tokens: tokens(ai),
      buildOutput: build.output,
    };
  }
  const preview = await startPreview(project, { liveReload: true });
  const scoreAll = async (ids: string[]) => {
    const browser = await launchBrowser();
    try {
      const dctx = await browser.newContext({ viewport: DESKTOP, deviceScaleFactor: 1 });
      const mctx = await browser.newContext({ viewport: MOBILE, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      for (const id of ids) {
        const p = site.pages.find((x) => x.id === id)!;
        const r = results.get(id)!;
        for (const [ctx, kind, vp, tile] of [
          [dctx, "desktop", DESKTOP, 1100],
          [mctx, "mobile", MOBILE, 1500],
        ] as const) {
          const orig = p.shots?.[kind];
          if (!orig) continue;
          const page = await ctx.newPage();
          try {
            await page.goto(preview.url + encodeURI(p.path), { waitUntil: "load", timeout: 30_000 });
            await page
              .evaluate(
                inBrowser(async () => {
                  for (let y = 0; y < document.documentElement.scrollHeight; y += 700) {
                    scrollTo(0, y);
                    await new Promise((r) => setTimeout(r, 40));
                  }
                  scrollTo(0, 0);
                }),
              )
              .catch(() => {});
            await page.waitForTimeout(300);
            const shot = await takeShots(page, path.join(project.work, "shots-new"), `${id}.${kind}`, vp, tile, kind === "desktop" ? 6 : 2);
            r[kind] = similarity(fs.readFileSync(orig.thumb), fs.readFileSync(shot.thumb)).score;
          } finally {
            await page.close();
          }
        }
      }
    } finally {
      await browser.close();
    }
  };

  const visualIds = visual.map((p) => p.id);
  log("Comparing the new pages with the original (screenshots)…");
  await scoreAll(visualIds);
  // best version per page: a fix round must never make a page worse
  const best = new Map<string, { spec: PageSpec; desktop: number; mobile?: number }>();
  const remember = (id: string) => {
    const r = results.get(id)!,
      cur = best.get(id);
    const score = r.desktop ?? 0;
    if (!cur || score >= cur.desktop) best.set(id, { spec: specs.get(id)!.spec, desktop: score, mobile: r.mobile });
  };
  visualIds.forEach(remember);

  if (!ai.isMock) {
    for (let round = 1; round <= cfg.maxFixRounds; round++) {
      const todo = visualIds.filter((id) => specs.get(id)?.mode === "ai" && (results.get(id)!.desktop ?? 100) < matchTarget(cfg));
      if (!todo.length) break;
      let changed = false;
      for (const id of todo) {
        const p = site.pages.find((x) => x.id === id)!;
        const r = results.get(id)!;
        try {
          log(`AI: fixing ${p.path} (round ${round}, match ${r.desktop}%)…`);
          const newShotsDir = path.join(project.work, "shots-new");
          const newTiles = fs
            .readdirSync(newShotsDir)
            .filter((f) => f.startsWith(`${id}.desktop.tile`))
            .sort()
            .map((f) => path.join(newShotsDir, f));
          const fix = await ai.json({
            task: `fix ${id} r${round}`,
            system: systemFix(),
            schema: FixSchema,
            logDir,
            maxOutputTokens: 9000,
            text: [
              `Page ${p.path} (id "${id}"). Current visual match: desktop ${r.desktop}%, mobile ${r.mobile ?? "n/a"}%.`,
              `Theme: ${themeVars(theme)}`,
              `Current spec:\n${JSON.stringify(specs.get(id)!.spec)}`,
              `Content blocks:\n${blocksSummary(p)}`,
            ].join("\n\n"),
            images: [
              ...tileImages(p.shots?.desktop, 1100, "ORIGINAL desktop", 4),
              ...newTiles.slice(0, 4).map((t, i) => readImg(t, DESKTOP.width, 1100, `REBUILT desktop — slice ${i + 1}`)),
            ],
          });
          r.rounds = round;
          if (fix && (fix.changes?.length ?? 1) > 0) {
            specs.set(id, { spec: { sections: fix.sections, pageCss: fix.pageCss }, mode: "ai" });
            if (fix.themePatch?.colors) Object.assign(theme.colors, fix.themePatch.colors);
            for (const k of ["headingWeight", "radius", "buttonRadius", "maxWidth", "baseSize", "customCss"] as const) {
              if (fix.themePatch?.[k]) (theme as any)[k] = fix.themePatch[k];
            }
            if (fix.changes?.length) r.notes.push(`round ${round}: ${fix.changes.slice(0, 3).join("; ")}`);
            changed = true;
          }
        } catch (e: any) {
          if (e instanceof CostCapError) {
            warnings.push(e.message);
            break;
          }
          r.notes.push(`fix round ${round} failed: ${String(e?.message || e).slice(0, 120)}`);
        }
      }
      if (!changed) break;
      writeProjectData(project, buildSiteJson(site, theme, analysis), compose());
      log("Rebuilding…");
      build = await buildSite(project);
      if (!build.ok) {
        warnings.push("Rebuild after AI fixes failed; check the build output.");
        break;
      }
      preview.reload();
      await scoreAll(todo);
      todo.forEach(remember);
    }
    // restore the best version of any page that a fix round made worse
    const reverted = visualIds.filter((id) => (results.get(id)!.desktop ?? 0) < (best.get(id)?.desktop ?? 0));
    if (reverted.length) {
      for (const id of reverted) {
        const b = best.get(id)!;
        specs.set(id, { spec: b.spec, mode: "ai" });
        const r = results.get(id)!;
        r.notes.push(`kept the better earlier version (${b.desktop}% instead of ${r.desktop}%)`);
        r.desktop = b.desktop;
        r.mobile = b.mobile;
      }
      writeProjectData(project, buildSiteJson(site, theme, analysis), compose());
      log("Restoring the best versions…");
      build = await buildSite(project);
      preview.reload();
    }
  }

  project.saveState({
    step: "built",
    scores: Object.fromEntries(
      [...results.values()].filter((r) => r.desktop !== undefined).map((r) => [r.id, { desktop: r.desktop, mobile: r.mobile, rounds: r.rounds }]),
    ),
  });
  if (!opts.keepPreview) await preview.close();
  return { ok: true, pages: [...results.values()], warnings, costUsd: ai.spentUsd(), tokens: tokens(ai), preview: opts.keepPreview ? preview : undefined };
}

function tokens(ai: AIClient) {
  return ai.entries.reduce((t, e) => ({ input: t.input + e.inputTokens, output: t.output + e.outputTokens }), { input: 0, output: 0 });
}

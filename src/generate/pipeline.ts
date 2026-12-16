import fs from "node:fs";
import path from "node:path";
import { type Agent, type AgentSet, loadAgents } from "../agents/index.js";
import { type AIClient, type AIImage, CostCapError, estimateImageTokens, estimateTextTokens } from "../ai/client.js";
import { buildSiteGraph, pageLinksForAI, type SiteGraph, structureForAI } from "../capture/graph.js";
import { DESKTOP, inBrowser, MOBILE, takeShots } from "../capture/index.js";
import { collectLegal, privacyNotes } from "../capture/legal.js";
import type { CapturedPage, CapturedSite, Shot } from "../capture/types.js";
import { formatBytes, type PageWeight, PRIVACY_FRIENDLY, trackWeight } from "../capture/weight.js";
import { launchBrowser } from "../core/browser.js";
import type { Config } from "../core/config.js";
import { similarity } from "../core/image.js";
import type { Project } from "../core/project.js";
import { type AuditResult, auditSite } from "./audit.js";
import { buildSite, type PreviewServer, startPreview } from "./build.js";
import {
  checkSiteResponsive,
  embedsUsed,
  type LegalCheck,
  type LinkParity,
  linkParity,
  type ResponsiveSummary,
  summarizeResponsive,
  verifyLegal,
} from "./checks.js";
import { buildSiteJson, downloadSiteAssets, pageJsonFromContent, pageJsonFromSpec, writeProjectData, writeRedirects } from "./compose.js";
import { type OptimizeResult, optimizeImages } from "./optimize.js";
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
  /** Network cost of the original page vs the new one (desktop) */
  weightBefore?: PageWeight;
  weightAfter?: PageWeight;
}

export interface GenerateResult {
  ok: boolean;
  pages: PageResult[];
  warnings: string[];
  /** AI cost of this run */
  costUsd: number;
  /** AI cost of all runs in this project folder (what the cost cap counts) */
  totalCostUsd: number;
  /** Tokens of this run (cached answers count 0) */
  tokens: { input: number; output: number };
  buildOutput?: string;
  preview?: PreviewServer;
  /** Image optimization (null: sharp not available) */
  images?: OptimizeResult | null;
  /** Old URLs redirected to new ones (_redirects / vercel.json) */
  redirects?: number;
  /** SEO/quality checks on the final build */
  audit?: AuditResult;
  /** The original site's knowledge tree (pages, links, depth) */
  graph?: SiteGraph;
  /** Original links between pages, kept on the new site */
  links?: LinkParity;
  /** Legal texts verified word for word, and notes for a lawyer */
  legal?: LegalCheck;
  /** Mobile/tablet checks of the new site (and the original's mobile view) */
  responsive?: ResponsiveSummary;
}

/** Which pages get a visual (screenshot-guided) build; the rest use their own HTML content. */
export function planVisualPages(site: CapturedSite): CapturedPage[] {
  const withShots = site.pages.filter((p) => p.extract && p.shots?.desktop);
  const visual: CapturedPage[] = [];
  const groups = new Set<string>();
  for (const p of withShots) {
    const needs = p.kind === "home" || p.kind === "contact" || !p.contentHtml || (p.layoutKey || "").startsWith("unique:");
    // legal pages are never redesigned: their exact text is used as it is
    if (!needs || p.legal || p.kind === "post" || p.kind === "archive") continue;
    const key = p.contentHtml ? p.id : p.layoutKey || p.id;
    if (p.contentHtml || !groups.has(key) || p.kind === "home") {
      visual.push(p);
      groups.add(key);
    }
  }
  return visual;
}

export interface CostPart {
  agent: string;
  name: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  usd: number | null;
}

/**
 * Estimate before spending: analysis + one design per key page + worst-case fix rounds,
 * each priced with the model its agent is routed to.
 */
export function estimateCost(site: CapturedSite, ai: AIClient, maxFixRounds: number, agents: AgentSet = loadAgents()) {
  const pages = planVisualPages(site).slice(0, MAX_AI_PAGES);
  const tile = estimateImageTokens(DESKTOP.width, 1100);
  const mobileTile = estimateImageTokens(MOBILE.width, 1500);
  const promptT = (a: Agent) => estimateTextTokens(a.system);
  const blocksT = (p: CapturedPage) => Math.min(p.extract?.blocks.length || 0, MAX_BLOCKS) * 40;
  const parts: { agent: Agent; input: number; output: number }[] = [];

  const an = agents.analyzer;
  parts.push({ agent: an, input: promptT(an) + 2500 + Math.min(1, an.maxImages) * tile, output: Math.min(an.maxOutputTokens, 2500) });

  const de = agents["page-designer"];
  const dSplit = designerSplit(de);
  let input = 0;
  let output = 0;
  for (const p of pages) {
    const tiles = Math.min(p.shots?.desktop?.tiles.length ?? 0, dSplit.desktop);
    input += promptT(de) + 600 + blocksT(p) + tiles * tile + (p.shots?.mobile && dSplit.mobile ? mobileTile : 0);
    output += Math.min(de.maxOutputTokens, 3500);
  }
  parts.push({ agent: de, input, output });

  const fx = agents["page-fixer"];
  const half = fixerSplit(fx);
  input = 0;
  output = 0;
  for (const p of pages) {
    const tiles = Math.min(p.shots?.desktop?.tiles.length ?? 0, half);
    input += maxFixRounds * (promptT(fx) + 600 + blocksT(p) + 3000 + 2 * tiles * tile);
    output += maxFixRounds * Math.min(fx.maxOutputTokens, 3500);
  }
  if (maxFixRounds > 0) parts.push({ agent: fx, input, output });

  const breakdown: CostPart[] = parts.map(({ agent, input, output }) => {
    const route = ai.route(agent);
    return {
      agent: agent.id,
      name: agent.name,
      provider: route.provider,
      model: route.model,
      inputTokens: input,
      outputTokens: output,
      usd: ai.usdFor(input, output, route),
    };
  });
  const sum = (k: "inputTokens" | "outputTokens") => breakdown.reduce((s, b) => s + b[k], 0);
  return {
    aiPages: pages.length,
    otherPages: site.pages.length - pages.length,
    inputTokens: sum("inputTokens"),
    outputTokens: sum("outputTokens"),
    usd: breakdown.every((b) => b.usd !== null) ? breakdown.reduce((s, b) => s + (b.usd ?? 0), 0) : null,
    breakdown,
    /** Agents whose own provider can't be used (missing key…) */
    routeWarnings: [...new Set(parts.flatMap((p) => ai.route(p.agent).warnings))],
  };
}

/** Designer images: desktop slices + one mobile screenshot (when the agent allows 2+ images). */
function designerSplit(a: Pick<Agent, "maxImages">) {
  return { desktop: Math.max(1, a.maxImages - (a.maxImages >= 2 ? 1 : 0)), mobile: a.maxImages >= 2 ? 1 : 0 };
}

/** Fixer images: half ORIGINAL, half REBUILT. */
function fixerSplit(a: Pick<Agent, "maxImages">) {
  return Math.max(1, Math.floor(a.maxImages / 2));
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

/** In-page anchors the menu points to (one-page sites): the AI sets them as `anchor` on the matching section. */
function anchorHint(p: CapturedPage): string {
  const linked = (p.extract?.anchors ?? []).filter((a) => a.linked);
  if (!linked.length) return "";
  return `Anchors that menu links point to on this page (set "anchor" on the section that starts there): ${linked.map((a) => `#${a.id} at y=${a.y}`).join(", ")}`;
}

/** Max blocks sent to the AI per page (keeps very long pages within context and budget). */
const MAX_BLOCKS = 350;

function blocksSummary(p: CapturedPage): string {
  const all = p.extract?.blocks || [];
  const lines = all.slice(0, MAX_BLOCKS).map((b) => {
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
  if (all.length > MAX_BLOCKS)
    lines.push(`… ${all.length - MAX_BLOCKS} more blocks not shown (very long page): keep the remaining content as richtext sections in reading order.`);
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
  /** Agents to use (default: loaded from agents/*.md with project and user overrides) */
  agents?: AgentSet;
}): Promise<GenerateResult> {
  const { project, site, cfg, ai } = opts;
  const agents = opts.agents ?? loadAgents(project.dir);
  const ledgerStart = ai.entries.length;
  const runCost = () => ai.entries.slice(ledgerStart).reduce((sum, e) => sum + (e.usd ?? 0), 0);
  const log = opts.onStatus || (() => {});
  const warnings: string[] = [...site.warnings];
  const logDir = path.join(project.work, "ai-log");

  // 1) assets
  log("Downloading images and fonts…");
  const { fontFaces } = await downloadSiteAssets(site, project, log);
  const graph = buildSiteGraph(site);
  const legal = collectLegal(site);
  log("Optimizing images…");
  const images = await optimizeImages(project, log).catch(() => null);
  const redirects = writeRedirects(project, site);
  // tracking that is NOT carried over (needs consent): tell the owner
  const dropped = (site.trackers ?? []).filter((t) => !PRIVACY_FRIENDLY.has(t.name) || !site.analytics);
  if (dropped.length)
    warnings.push(
      `The original site used ${dropped.map((t) => (t.id ? `${t.name} (${t.id})` : t.name)).join(", ")}. The new site has no tracking (faster, no cookie banner needed). ` +
        `For visitor statistics without cookies, set "analytics" in src/data/site.json (Plausible, Umami or Cloudflare).`,
    );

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
        // the knowledge tree: which pages matter (menu, links, depth)
        structure: structureForAI(graph),
        // exact legal texts: the most reliable source of business facts (company, address, phone, VAT)
        legal: {
          footerLines: legal.footer.lines,
          pages: legal.pages.map((lp) => ({ path: lp.path, title: lp.title, type: lp.type })),
          imprint: (legal.pages.find((lp) => lp.type === "imprint") ?? legal.pages.find((lp) => lp.type === "terms"))?.text.slice(0, 3000),
        },
      };
      analysis = await ai.json({
        task: "analyze",
        agent: agents.analyzer,
        schema: AnalysisSchema,
        logDir,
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
          agent: agents["page-designer"],
          schema: PageSpecSchema,
          logDir,
          text: [
            `Page: ${p.path} (id "${p.id}", kind ${p.kind}, title "${p.title}")`,
            `Theme already applied: ${themeVars(theme)}`,
            `Content blocks (id | section | content | position@x,y size):`,
            blocksSummary(p),
            pageLinksForAI(graph, p.path),
            anchorHint(p),
          ]
            .filter(Boolean)
            .join("\n\n"),
          images: [
            ...tileImages(p.shots?.desktop, 1100, "ORIGINAL desktop", designerSplit(agents["page-designer"]).desktop),
            ...tileImages(p.shots?.mobile, 1500, "ORIGINAL mobile", designerSplit(agents["page-designer"]).mobile),
          ],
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
      costUsd: runCost(),
      totalCostUsd: ai.spentUsd(),
      tokens: tokens(ai, ledgerStart),
      buildOutput: build.output,
    };
  }
  const preview = await startPreview(project, { liveReload: true });
  const scoreAll = async (ids: string[]) => {
    const browser = await launchBrowser();
    try {
      const dctx = await browser.newContext({ viewport: DESKTOP, deviceScaleFactor: 1 });
      const mctx = await browser.newContext({ viewport: MOBILE, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      const queue = [...ids];
      let done = 0;
      const scoreOne = async (id: string) => {
        const p = site.pages.find((x) => x.id === id)!;
        const r = results.get(id);
        if (!r) return;
        if (ids.length > 6 && ++done % 5 === 0) log(`Comparing pages with the original ${done}/${ids.length}…`);
        for (const [ctx, kind, vp, tile] of [
          [dctx, "desktop", DESKTOP, 1100],
          [mctx, "mobile", MOBILE, 1500],
        ] as const) {
          const orig = p.shots?.[kind];
          if (!orig) continue;
          const page = await ctx.newPage();
          const weight = kind === "desktop" ? trackWeight(page, "127.0.0.1") : null;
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
            if (weight) {
              const w = await weight.stop();
              r.weightBefore = p.weight;
              r.weightAfter = { bytes: w.bytes, requests: w.requests, thirdParties: w.thirdParties };
            }
          } finally {
            await page.close();
          }
        }
      };
      // three pages at a time: every page of a large site gets compared
      await Promise.all(
        [1, 2, 3].map(async () => {
          for (let id = queue.shift(); id; id = queue.shift()) await scoreOne(id);
        }),
      );
    } finally {
      await browser.close();
    }
  };

  const visualIds = visual.map((p) => p.id);
  // every page with screenshots is compared with its original (AI fix rounds only touch AI-designed pages)
  const shotIds = site.pages.filter((p) => p.shots?.desktop && results.has(p.id)).map((p) => p.id);
  log(`Comparing ${shotIds.length} new pages with the original (screenshots)…`);
  await scoreAll([...new Set([...visualIds, ...shotIds])]);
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
            agent: agents["page-fixer"],
            schema: FixSchema,
            logDir,
            text: [
              `Page ${p.path} (id "${id}"). Current visual match: desktop ${r.desktop}%, mobile ${r.mobile ?? "n/a"}%.`,
              `Theme: ${themeVars(theme)}`,
              `Current spec:\n${JSON.stringify(specs.get(id)!.spec)}`,
              `Content blocks:\n${blocksSummary(p)}`,
            ].join("\n\n"),
            images: [
              ...tileImages(p.shots?.desktop, 1100, "ORIGINAL desktop", fixerSplit(agents["page-fixer"])),
              ...newTiles.slice(0, fixerSplit(agents["page-fixer"])).map((t, i) => readImg(t, DESKTOP.width, 1100, `REBUILT desktop — slice ${i + 1}`)),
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
  // checks on the final build: responsiveness, legal texts word for word, links kept, privacy policy
  log("Checking mobile and tablet layouts…");
  let responsive: ResponsiveSummary | undefined;
  try {
    const browser = await launchBrowser();
    try {
      responsive = summarizeResponsive(site, await checkSiteResponsive(browser, preview.url, site, visualIds));
    } finally {
      await browser.close();
    }
  } catch (e) {
    warnings.push(`Responsive check could not run: ${(e as Error).message}`);
  }
  if (!opts.keepPreview) await preview.close();
  const audit = auditSite(project);
  const legalCheck = verifyLegal(project, legal);
  legalCheck.notes.push(
    ...privacyNotes(legal, {
      analytics: site.analytics?.provider,
      embeds: embedsUsed(project),
      googleFontsRemoved: (site.pages.find((p) => p.path === "/")?.weight?.thirdParties ?? []).some((h) => /fonts\.(googleapis|gstatic)\.com/.test(h)),
    }),
  );
  for (const lp of legalCheck.pages.filter((x) => x.kept < x.sentences))
    warnings.push(`Legal text on ${lp.path} is incomplete on the new site (${lp.kept}/${lp.sentences} sentences). See the report.`);
  if (legalCheck.footer.missing.length) warnings.push(`${legalCheck.footer.missing.length} legal footer lines are missing on the new site. See the report.`);
  const links = linkParity(project, graph);
  fs.writeFileSync(path.join(project.work, "site-graph.json"), JSON.stringify(graph, null, 2));
  return {
    ok: true,
    pages: [...results.values()],
    warnings,
    costUsd: runCost(),
    totalCostUsd: ai.spentUsd(),
    tokens: tokens(ai, ledgerStart),
    preview: opts.keepPreview ? preview : undefined,
    images,
    redirects,
    audit,
    graph,
    links,
    legal: legalCheck,
    responsive,
  };
}

/** One line per visual page: "/ 2.4 MB → 310 KB (−87%), 78 → 14 requests, 9 → 0 third parties" */
export function weightSummary(r: PageResult): string | null {
  const a = r.weightBefore,
    b = r.weightAfter;
  if (!a || !b || !a.bytes) return null;
  const pct = Math.round((1 - b.bytes / a.bytes) * 100);
  return `${formatBytes(a.bytes)} → ${formatBytes(b.bytes)} (${pct >= 0 ? "−" : "+"}${Math.abs(pct)}%), ${a.requests} → ${b.requests} requests, ${a.thirdParties.length} → ${b.thirdParties.length} third parties`;
}

function tokens(ai: AIClient, from = 0) {
  return ai.entries.slice(from).reduce((t, e) => ({ input: t.input + e.inputTokens, output: t.output + e.outputTokens }), { input: 0, output: 0 });
}

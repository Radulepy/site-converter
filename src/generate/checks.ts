import fs from "node:fs";
import path from "node:path";
import * as cheerio from "cheerio";
import type { Browser } from "playwright-core";
import type { SiteGraph } from "../capture/graph.js";
import { inBrowser } from "../capture/index.js";
import { htmlToText, type LegalRecord, normalizeForCompare } from "../capture/legal.js";
import { checkResponsive, type ResponsiveResult } from "../capture/responsive.js";
import type { CapturedSite } from "../capture/types.js";
import type { Project } from "../core/project.js";

/** dist/<path>/index.html for a site path, if it was built. */
export function distFile(project: Project, pagePath: string): string | null {
  const p = pagePath === "/" ? "" : pagePath.replace(/^\/|\/$/g, "");
  for (const f of [path.join(project.distDir, p, "index.html"), path.join(project.distDir, `${p}.html`)]) if (fs.existsSync(f)) return f;
  return null;
}

// ---------- legal texts ----------

export interface LegalCheck {
  pages: { path: string; title: string; type: string; sentences: number; kept: number; missing: string[] }[];
  footer: { lines: number; kept: number; missing: string[] };
  notes: string[];
}

const sentencesOf = (text: string) =>
  text
    .split(/\n+|(?<=[.!?;:])\s+(?=[A-ZÀ-ÖØ-ÞĂÂÎȘȚ0-9„"(])/u)
    .map((s) => normalizeForCompare(s))
    .filter((s) => s.length >= 12);

/** Every sentence of every legal page, and every legal footer line, must be in the built site. */
export function verifyLegal(project: Project, record: LegalRecord): LegalCheck {
  const pages: LegalCheck["pages"] = [];
  for (const lp of record.pages) {
    const f = distFile(project, lp.path);
    const $ = f ? cheerio.load(fs.readFileSync(f, "utf8")) : null;
    const built = normalizeForCompare(htmlToText($ ? $("main").html() || $("body").html() || "" : ""));
    const sentences = sentencesOf(lp.text);
    const missing = sentences.filter((s) => !built.includes(s));
    pages.push({
      path: lp.path,
      title: lp.title,
      type: lp.type,
      sentences: sentences.length,
      kept: sentences.length - missing.length,
      missing: missing.slice(0, 5),
    });
  }
  const home = distFile(project, "/");
  const footerText = home ? normalizeForCompare(htmlToText(cheerio.load(fs.readFileSync(home, "utf8"))("footer").html() || "")) : "";
  const missingLines = record.footer.lines.filter((l) => !footerText.includes(normalizeForCompare(l)));
  return {
    pages,
    footer: { lines: record.footer.lines.length, kept: record.footer.lines.length - missingLines.length, missing: missingLines },
    notes: [...record.notes],
  };
}

// ---------- links (knowledge tree) ----------

export interface LinkParity {
  /** original links between pages that both exist on the new site */
  checked: number;
  kept: number;
  /** grouped: one entry per missing target and area */
  missing: { to: string; area: string; text: string; pages: string[] }[];
}

function hrefsOf(file: string, pagePath: string): Set<string> {
  const $ = cheerio.load(fs.readFileSync(file, "utf8"));
  const out = new Set<string>();
  $("a[href]").each((_, a) => {
    const href = $(a).attr("href") || "";
    try {
      const u = new URL(href, `http://site.local${pagePath}`);
      if (u.host !== "site.local") return;
      let p = decodeURI(u.pathname);
      if (!p.endsWith("/") && !/\.[a-z0-9]{2,5}$/i.test(p)) p += "/";
      out.add(p);
    } catch {
      /* ignore */
    }
  });
  return out;
}

/** Does the new site keep the original's links between pages? (pages that exist on both sides) */
export function linkParity(project: Project, graph: SiteGraph): LinkParity {
  const exists = new Map<string, string>();
  for (const n of graph.nodes) {
    const f = distFile(project, n.path);
    if (f) exists.set(n.path, f);
  }
  const cache = new Map<string, Set<string>>();
  const groups = new Map<string, LinkParity["missing"][number]>();
  let checked = 0;
  let kept = 0;
  for (const e of graph.edges) {
    const from = exists.get(e.from);
    if (!from || !exists.has(e.to)) continue;
    checked++;
    if (!cache.has(e.from)) cache.set(e.from, hrefsOf(from, e.from));
    if (cache.get(e.from)!.has(e.to)) {
      kept++;
      continue;
    }
    const key = `${e.to}|${e.area}`;
    if (!groups.has(key)) groups.set(key, { to: e.to, area: e.area, text: e.text, pages: [] });
    groups.get(key)!.pages.push(e.from);
  }
  return { checked, kept, missing: [...groups.values()].sort((a, b) => b.pages.length - a.pages.length) };
}

// ---------- responsiveness of the new site ----------

export const CHECK_WIDTHS = [320, 390, 768, 1024];

export interface ResponsivePage {
  path: string;
  results: ResponsiveResult[];
}

/**
 * Representative pages (every key page, one per layout, a few posts) at 320/390/768/1024 px,
 * and every other page at 320 px (reflow). Returns one entry per page checked.
 */
export async function checkSiteResponsive(browser: Browser, baseUrl: string, site: CapturedSite, keyIds: string[]): Promise<ResponsivePage[]> {
  const reps = new Set<string>(keyIds);
  const layouts = new Set<string>();
  let posts = 0;
  for (const p of site.pages) {
    if (p.kind === "post" ? posts++ < 3 : !layouts.has(p.layoutKey || p.kind)) reps.add(p.id);
    layouts.add(p.layoutKey || p.kind);
    if (p.legal) reps.add(p.id);
  }
  const out: ResponsivePage[] = [];
  const contexts = new Map<number, Awaited<ReturnType<Browser["newContext"]>>>();
  for (const w of CHECK_WIDTHS)
    contexts.set(w, await browser.newContext({ viewport: { width: w, height: 800 }, deviceScaleFactor: 1, isMobile: w < 768, hasTouch: w < 1024 }));
  try {
    for (const p of site.pages) {
      const widths = reps.has(p.id) ? CHECK_WIDTHS : [320];
      const results: ResponsiveResult[] = [];
      for (const w of widths) {
        const page = await contexts.get(w)!.newPage();
        try {
          await page.goto(baseUrl + encodeURI(p.path), { waitUntil: "load", timeout: 30_000 });
          results.push((await page.evaluate(inBrowser(checkResponsive))) as unknown as ResponsiveResult);
        } catch {
          /* page missing or slow: reported by other checks */
        } finally {
          await page.close();
        }
      }
      if (results.length) out.push({ path: p.path, results });
    }
  } finally {
    for (const c of contexts.values()) await c.close();
  }
  return out;
}

export interface ResponsiveSummary {
  pagesChecked: number;
  widths: number[];
  /** pages wider than the screen at 320 px (WCAG reflow) */
  overflow320: string[];
  /** pages with small tap targets at 390 px (WCAG target size) */
  smallTargets: { path: string; count: number; examples: string[] }[];
  smallText: string[];
  viewportProblems: string[];
  /** the same rules on the original site's mobile view (390 px) */
  original: {
    pages: number;
    overflow: string[];
    smallTargets: number;
    smallTextPages: number;
    hiddenOnMobile: { path: string; count: number }[];
    viewportProblems: string[];
  };
}

export function summarizeResponsive(site: CapturedSite, pages: ResponsivePage[]): ResponsiveSummary {
  const at = (r: ResponsivePage, w: number) => r.results.find((x) => x.width === w);
  const orig = site.pages.filter((p) => p.responsive?.mobile);
  return {
    pagesChecked: pages.length,
    widths: CHECK_WIDTHS,
    overflow320: pages.filter((p) => (at(p, 320)?.overflowPx ?? 0) > 1).map((p) => p.path),
    smallTargets: pages
      .map((p) => ({ path: p.path, r: at(p, 390) }))
      .filter((x) => x.r && x.r.smallTargetCount > 0)
      .map((x) => ({ path: x.path, count: x.r!.smallTargetCount, examples: x.r!.smallTargets.slice(0, 3).map((t) => `${t.what} (${t.w}×${t.h})`) })),
    smallText: pages.filter((p) => (at(p, 390)?.smallTextPct ?? 0) >= 40).map((p) => p.path),
    viewportProblems: [...new Set(pages.flatMap((p) => p.results.filter((r) => !r.viewport.ok).map((r) => r.viewport.problem || "viewport")))],
    original: {
      pages: orig.length,
      overflow: orig.filter((p) => (p.responsive!.mobile!.overflowPx ?? 0) > 1).map((p) => p.path),
      smallTargets: orig.reduce((s, p) => s + (p.responsive!.mobile!.smallTargetCount ?? 0), 0),
      smallTextPages: orig.filter((p) => (p.responsive!.mobile!.smallTextPct ?? 0) >= 40).length,
      hiddenOnMobile: orig.filter((p) => p.responsive?.hiddenOnMobile?.length).map((p) => ({ path: p.path, count: p.responsive!.hiddenOnMobile!.length })),
      viewportProblems: [...new Set(orig.filter((p) => !p.responsive!.mobile!.viewport.ok).map((p) => p.responsive!.mobile!.viewport.problem || "viewport"))],
    },
  };
}

// ---------- privacy facts of the new site ----------

/** Which third-party services the new site can load, for checking the privacy policy. */
export function embedsUsed(project: Project): string[] {
  const all = project
    .pages()
    .map((p) => JSON.stringify(p))
    .join("\n");
  const found = new Set<string>();
  if (/youtube(-nocookie)?\.com/.test(all)) found.add("YouTube");
  if (/google\.[a-z.]+\/maps|maps\.google/.test(all)) found.add("Google Maps");
  if (/player\.vimeo\.com/.test(all)) found.add("Vimeo");
  if (/openstreetmap\.org/.test(all)) found.add("OpenStreetMap");
  if (/open\.spotify\.com/.test(all)) found.add("Spotify");
  return [...found];
}

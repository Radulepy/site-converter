import fs from "node:fs";
import path from "node:path";
import type { Browser, BrowserContext, Page } from "playwright-core";
import { launchBrowser } from "../core/browser.js";
import { downscalePng } from "../core/image.js";
import { readFromSources, type SourceItem } from "../sources/index.js";
import { extractPage } from "./extract.js";
import { buildSiteGraph } from "./graph.js";
import { resolveLanguage } from "./lang.js";
import { collectLegal, type LegalRecord, legalTypeOf } from "./legal.js";
import { isCrawlable, LEGAL_PATH, normalizeUrl, pageId, readSitemaps, urlPath } from "./net.js";
import { checkResponsive, hiddenTexts, type ResponsiveResult } from "./responsive.js";
import { detectTrackers, trackWeight } from "./weight.js";

export { LEGAL_PATH };

import type { CapturedPage, CapturedSite, PageExtract, Shot } from "./types.js";

export interface CaptureOptions {
  url: string;
  workDir: string;
  /** Pages to capture with screenshots; 0 = all (up to 2000) */
  maxPages: number;
  /** Click depth from the homepage; 0 = unlimited */
  maxDepth?: number;
  onStatus?: (msg: string) => void;
}

/** Safety limit when "all pages" is asked for (calendars and filters can generate endless URLs). */
export const HARD_PAGE_LIMIT = 2000;

export const DESKTOP = { width: 1366, height: 900 };
export const MOBILE = { width: 390, height: 844 };
const MAX_SHOT_HEIGHT = 9000;
const THUMB_WIDTH = 160;

/** CSS injected before screenshots: hides cookie banners, chat bubbles and pop-ups that would confuse the AI. */
export const HIDE_OVERLAYS_CSS = `
#CybotCookiebotDialog,#onetrust-banner-sdk,#onetrust-consent-sdk,.cky-consent-container,.cky-overlay,#cmplz-cookiebanner-container,.cmplz-cookiebanner,
#cookie-notice,#cookie-law-info-bar,.cli-modal,#moove_gdpr_cookie_info_bar,.cookie-notice-container,#BorlabsCookieBox,.borlabs-cookie,#usercentrics-root,
.iubenda-cs-container,#iubenda-cs-banner,.cc-window,.cc-banner,.cookieconsent,#gdpr-cookie-message,.gdpr-cookie-notice,
iframe[src*="tawk.to"],#tidio-chat,.crisp-client,#hubspot-messages-iframe-container,.intercom-lightweight-app,#launcher,
.elementor-popup-modal,.pum-overlay,.sgpb-popup-overlay,[id^="popup-"][style*="fixed"]{display:none!important;visibility:hidden!important}
html,body{overflow:visible!important}`;

/** Serialize a function for page.evaluate, with a shim for bundler helpers (esbuild's __name) that don't exist in the browser. */
export function inBrowser(fn: (...args: never[]) => unknown, ...args: unknown[]): string {
  return `(() => { const __name = (f) => f; return (${fn.toString()})(...${JSON.stringify(args)}); })()`;
}

async function preparePage(page: Page) {
  await page.addStyleTag({ content: HIDE_OVERLAYS_CSS }).catch(() => {});
  // scroll through the page to trigger lazy loading, then back to top
  await page
    .evaluate(async () => {
      const step = Math.max(400, innerHeight * 0.8);
      for (let y = 0; y < document.documentElement.scrollHeight && y < 30000; y += step) {
        scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 90));
      }
      scrollTo(0, 0);
      document.querySelectorAll("img[loading=lazy]").forEach((i) => ((i as HTMLImageElement).loading = "eager"));
    })
    .catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(400);
}

/** Full-page JPEG + AI tiles + small PNG thumbnail for scoring. Exported for reuse when screenshotting the new site. */
export async function takeShots(
  page: Page,
  outDir: string,
  name: string,
  vp: { width: number; height: number },
  tileHeight: number,
  maxTiles: number,
): Promise<Shot> {
  fs.mkdirSync(outDir, { recursive: true });
  const docH = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight)).catch(() => vp.height);
  const height = Math.max(vp.height, Math.min(docH, MAX_SHOT_HEIGHT));
  const clip = { x: 0, y: 0, width: vp.width, height };
  const full = path.join(outDir, `${name}.jpg`);
  await page.screenshot({ path: full, type: "jpeg", quality: 70, fullPage: true, clip });
  const tiles: string[] = [];
  for (let y = 0, i = 0; y < height && i < maxTiles; y += tileHeight, i++) {
    const t = path.join(outDir, `${name}.tile${i}.jpg`);
    await page.screenshot({ path: t, type: "jpeg", quality: 70, fullPage: true, clip: { x: 0, y, width: vp.width, height: Math.min(tileHeight, height - y) } });
    tiles.push(t);
  }
  const png = await page.screenshot({ type: "png", fullPage: true, clip });
  const thumb = path.join(outDir, `${name}.thumb.png`);
  fs.writeFileSync(thumb, downscalePng(png, THUMB_WIDTH));
  return { full, tiles, width: vp.width, height, thumb };
}

function classifyKind(path_: string, ex: PageExtract | undefined, wp?: SourceItem, pageForPosts?: string): CapturedPage["kind"] {
  if (path_ === "/") return "home";
  if (wp?.type === "post" || /\bsingle-post\b/.test(ex?.bodyClass || "")) return "post";
  if ((pageForPosts && path_ === pageForPosts) || /\b(blog|archive|category)\b/.test(ex?.bodyClass || "")) return "archive";
  if (ex?.blocks.some((b) => b.tag === "form" && (b.fields?.length || 0) >= 2)) return "contact";
  return "page";
}

/** Group pages that share a design, so the AI builds each layout once. */
function layoutKeyFor(p: CapturedPage): string {
  if (p.kind === "home" || p.kind === "post" || p.kind === "archive") return p.kind;
  const tpl = /page-template-([a-z0-9-]+)/.exec(p.extract?.bodyClass || "")?.[1];
  const builder = /elementor-page|et_pb_pagebuilder_layout/.test(p.extract?.bodyClass || "") ? "builder" : "std";
  if (builder === "builder") return `unique:${p.id}`; // page-builder pages are usually unique designs
  return `page:${tpl || "default"}:${p.kind}`;
}

/** Runs in the page: cookieless analytics that can be kept as they are (no consent banner needed). */
function findCookielessAnalytics() {
  const p = document.querySelector<HTMLScriptElement>('script[data-domain][src*="plausible"]');
  if (p?.dataset.domain) return { provider: "plausible", id: p.dataset.domain, src: p.src };
  const u = document.querySelector<HTMLScriptElement>("script[data-website-id]");
  if (u?.dataset.websiteId) return { provider: "umami", id: u.dataset.websiteId, src: u.src };
  const c = document.querySelector<HTMLScriptElement>("script[data-cf-beacon]");
  if (c) {
    try {
      const token = JSON.parse(c.dataset.cfBeacon || "{}").token;
      if (token) return { provider: "cloudflare", id: token };
    } catch {
      /* not JSON */
    }
  }
  return undefined;
}

export async function captureSite(opts: CaptureOptions): Promise<CapturedSite> {
  const log = opts.onStatus || (() => {});
  const start = normalizeUrl(opts.url);
  const origin = new URL(start).origin;
  const shotsDir = path.join(opts.workDir, "shots");
  const site: CapturedSite = {
    url: start,
    origin,
    capturedAt: new Date().toISOString(),
    platform: { name: "unknown", evidence: [], wpRest: false },
    name: "",
    description: "",
    lang: "en",
    nav: [],
    footer: { text: "", links: [] },
    pages: [],
    skipped: [],
    warnings: [],
    media: {},
  };

  // 1) Platform APIs (WordPress REST, …): exact content, optional
  log("Checking the platform…");
  const src = await readFromSources(origin, opts.maxPages * 3);
  const wp = { ok: !!src, items: src?.items ?? [], pageForPosts: undefined as string | undefined };
  const wpByPath = new Map<string, SourceItem>();
  if (src) {
    site.platform = { name: src.platform, evidence: [`${src.adapter} API`], wpRest: src.adapter === "wordpress" };
    site.name = src.name || "";
    site.description = src.description || "";
    src.items.forEach((it) => wpByPath.set(urlPath(it.link), it));
    site.skipped.push(...src.skipped);
    log(`${src.platform} found: ${src.items.length} public items${src.skipped.length ? `, ${src.skipped.length} private/unreadable skipped` : ""}`);
  }

  // 2) Deep crawl, breadth-first: every internal link on every page, at any depth, up to the page limit.
  //    Order: legal pages first (they must survive the limit), then by click depth from the homepage,
  //    then pages only known from the platform API or sitemaps (not linked anywhere: orphans).
  log("Reading sitemaps…");
  const sitemapUrls = await readSitemaps(origin);
  const browser: Browser = await launchBrowser();
  const desktop: BrowserContext = await browser.newContext({ viewport: DESKTOP, deviceScaleFactor: 1, ignoreHTTPSErrors: true, locale: "en-US" });
  const mobile: BrowserContext = await browser.newContext({ viewport: MOBILE, deviceScaleFactor: 1, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true });

  const maxPages = opts.maxPages > 0 ? opts.maxPages : HARD_PAGE_LIMIT;
  const maxDepth = opts.maxDepth && opts.maxDepth > 0 ? opts.maxDepth : Number.POSITIVE_INFINITY;
  const UNLINKED = 1000; // depth for pages known only from sitemaps / the platform API
  type QItem = { url: string; path: string; depth: number };
  const known = new Map<string, QItem>(); // every page path seen (queued, captured or failed)
  const queue: QItem[] = [];
  const discover = (u: string | undefined, depth: number) => {
    if (!u || !isCrawlable(u, origin)) return;
    let p: string;
    try {
      p = urlPath(u);
    } catch {
      return;
    }
    const prev = known.get(p);
    if (prev) {
      if (depth < prev.depth) prev.depth = depth; // found closer to the homepage while still queued
      return;
    }
    if (depth > maxDepth && depth < UNLINKED) return;
    const item = { url: origin + encodeURI(p).replace(/%25/g, "%"), path: p, depth };
    known.set(p, item);
    queue.push(item);
  };
  const takeNext = (): QItem | undefined => {
    let best = -1;
    for (let i = 0; i < queue.length; i++) {
      if (best < 0) {
        best = i;
        continue;
      }
      const a = queue[i],
        b = queue[best];
      const la = LEGAL_PATH.test(a.path),
        lb = LEGAL_PATH.test(b.path);
      if (la !== lb ? la : a.depth < b.depth) best = i;
    }
    return best < 0 ? undefined : queue.splice(best, 1)[0];
  };
  site.redirects = [];

  try {
    let index = 0;
    const captureOne = async (u: string, depth: number): Promise<CapturedPage | null> => {
      let p = urlPath(u);
      const pageIdx = index++;
      const page = await desktop.newPage();
      const weight = trackWeight(page, new URL(origin).hostname);
      try {
        const resp = await page.goto(u, { waitUntil: "load", timeout: 45_000 });
        if (!resp || resp.status() >= 400) {
          site.skipped.push({ url: u, reason: `HTTP ${resp?.status() ?? "no response"}` });
          return null;
        }
        // server redirects are part of the site's structure (and become redirects on the new site)
        const finalPath = urlPath(page.url());
        if (finalPath !== p && isCrawlable(page.url(), origin)) {
          site.redirects!.push({ from: p, to: finalPath });
          if (known.has(finalPath) && known.get(finalPath) !== known.get(p)) {
            site.skipped.push({ url: u, reason: `redirects to ${finalPath}` });
            return null;
          }
          known.set(finalPath, { url: page.url(), path: finalPath, depth });
          p = finalPath;
        }
        const id = pageId(p);
        await preparePage(page);
        const ex = (await page.evaluate(inBrowser(extractPage, pageIdx))) as unknown as PageExtract;
        if (pageIdx === 0) site.analytics = (await page.evaluate(inBrowser(findCookielessAnalytics)).catch(() => undefined)) as any;
        const dShot = await takeShots(page, shotsDir, `${id}.desktop`, DESKTOP, 1100, 5);
        const w8 = await weight.stop();
        if (pageIdx === 0) site.trackers = detectTrackers(w8.urls);
        const mp = await mobile.newPage();
        let mShot: Shot | undefined;
        let responsive: CapturedPage["responsive"];
        try {
          await mp.goto(page.url(), { waitUntil: "load", timeout: 45_000 });
          await preparePage(mp);
          mShot = await takeShots(mp, shotsDir, `${id}.mobile`, MOBILE, 1500, 3);
          // the original's mobile view, by the same rules the new site is checked with
          const texts = ex.blocks.filter((b) => b.tag === "heading" || b.tag === "text").map((b) => b.text || "");
          responsive = {
            mobile: (await mp.evaluate(inBrowser(checkResponsive))) as unknown as ResponsiveResult,
            hiddenOnMobile: (await mp.evaluate(inBrowser(hiddenTexts, texts.slice(0, 300)))) as unknown as string[],
          };
        } catch (e: any) {
          site.warnings.push(`Mobile screenshot failed for ${p}: ${e?.message || e}`);
        } finally {
          await mp.close();
        }
        const w = wpByPath.get(p);
        const cp: CapturedPage = {
          id,
          url: page.url(),
          path: p,
          kind: "page",
          title: w?.seoTitle && pageIdx === 0 ? w.seoTitle : w?.title || ex.title.split(/\s[|–—-]\s/)[0] || ex.title,
          description: w?.seoDescription || ex.description || "",
          image: w?.featuredImage || w?.ogImage || ex.ogImage,
          date: w?.date,
          modified: w?.modified,
          author: w?.author,
          categories: w?.categories,
          tags: w?.tags,
          excerpt: w?.excerpt,
          contentHtml: w?.contentHtml,
          extract: ex,
          shots: { desktop: dShot, mobile: mShot },
          weight: { bytes: w8.bytes, requests: w8.requests, thirdParties: w8.thirdParties },
          depth,
          responsive,
        };
        cp.kind = classifyKind(p, ex, w, wp.pageForPosts);
        cp.layoutKey = layoutKeyFor(cp);
        return cp;
      } catch (e: any) {
        site.skipped.push({ url: u, reason: `could not capture: ${String(e?.message || e).split("\n")[0]}` });
        return null;
      } finally {
        await page.close();
      }
    };

    // home first: gives nav, footer, tokens, platform hints
    log("Capturing the homepage…");
    known.set(urlPath(start), { url: start, path: urlPath(start), depth: 0 });
    const home = await captureOne(start, 0);
    if (!home) {
      const why =
        site.skipped
          .filter((x) => urlPath(x.url) === "/")
          .map((x) => x.reason)
          .pop() || "unknown error";
      throw new Error(`Could not open ${start} (${why}). Check the address and your internet connection.`);
    }
    site.pages.push(home);
    const hx = home.extract!;
    site.lang = hx.lang || "en";
    site.name ||= hx.siteTitle || hx.logo?.text || hx.title.split(/\s[|–—-]\s/).pop() || new URL(origin).host;
    site.description ||= hx.description;
    site.logo = hx.logo?.src;
    site.favicon = hx.favicon;
    site.nav = hx.nav.filter((n) => isCrawlable(n.href, origin) || /^https?:/.test(n.href));
    site.footer = hx.footer;
    site.menu = hx.menu;
    site.tokens = hx.tokens;
    if (!wp.ok && hx.hints.length) site.platform = { name: hx.hints[0], evidence: hx.hints, wpRest: false };
    const builder = hx.hints.find((h) => ["elementor", "divi", "wpbakery", "gutenberg"].includes(h));
    if (builder) site.platform.pageBuilder = builder;
    if (hx.hints.includes("woocommerce")) site.warnings.push("WooCommerce shop detected: shop, cart and checkout pages are skipped (not supported yet).");

    for (const l of hx.links ?? []) discover(l.href, 1);
    for (const n of site.nav) discover(n.href, 1);
    for (const l of hx.footer.links) discover(l.href, 1);
    for (const it of wp.items) discover(it.link, UNLINKED);
    for (const u of sitemapUrls) discover(u, UNLINKED);

    let captured = 1;
    let inFlight = 0;
    const worker = async () => {
      for (;;) {
        if (captured + inFlight >= maxPages) {
          if (inFlight === 0) return;
          await new Promise((r) => setTimeout(r, 100));
          continue;
        }
        const item = takeNext();
        if (!item) {
          if (inFlight === 0) return;
          await new Promise((r) => setTimeout(r, 100));
          continue;
        }
        inFlight++;
        try {
          log(`Capturing page ${captured + inFlight}${queue.length ? ` (${queue.length} more found)` : ""}: ${item.path}`);
          const cp = await captureOne(item.url, item.depth >= UNLINKED ? -1 : item.depth);
          if (cp) {
            site.pages.push(cp);
            captured++;
            const d = item.depth >= UNLINKED ? UNLINKED : item.depth + 1;
            for (const l of cp.extract?.links ?? []) discover(l.href, d);
          }
        } finally {
          inFlight--;
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    site.crawl = { limit: maxPages, maxDepth: Number.isFinite(maxDepth) ? maxDepth : 0, notCaptured: queue.map((q) => q.path).slice(0, 500) };
    if (queue.length)
      site.warnings.push(
        `${queue.length} more pages were found but not captured (limit ${maxPages}). Raise "maxPages" in settings (0 = everything) or use --max-pages to include them.`,
      );
  } finally {
    await browser.close();
  }

  // WordPress items that were not screenshotted (e.g. most blog posts) are still migrated from the REST content
  const capturedPaths = new Set(site.pages.map((p) => p.path));
  for (const it of wp.items) {
    const p = urlPath(it.link);
    if (capturedPaths.has(p) || !isCrawlable(it.link, origin)) continue;
    const id = pageId(p);
    site.pages.push({
      id,
      url: it.link,
      path: p,
      kind: it.type === "post" ? "post" : "page",
      title: it.title,
      description: it.seoDescription || it.excerpt || "",
      image: it.featuredImage || it.ogImage,
      date: it.date,
      modified: it.modified,
      author: it.author,
      categories: it.categories,
      tags: it.tags,
      excerpt: it.excerpt,
      contentHtml: it.contentHtml,
      layoutKey: it.type === "post" ? "post" : "page:default:page",
    });
    capturedPaths.add(p);
  }

  // the declared <html lang> is often the WordPress default ("en-US" on a Romanian site): check the content
  const sample = site.pages
    .slice(0, 12)
    .flatMap((p) => [
      ...(p.extract?.blocks ?? []).filter((b) => b.tag === "text" || b.tag === "heading").map((b) => b.text || ""),
      (p.contentHtml || "").replace(/<[^>]*>/g, " "),
    ])
    .join(" ");
  const language = resolveLanguage(site.lang, sample);
  if (language.note) site.warnings.push(language.note);
  site.lang = language.lang;

  // stable order: home, pages, contact, archive, posts by date
  const rank = { home: 0, page: 1, contact: 2, archive: 3, post: 4 } as const;
  site.pages.sort((a, b) => rank[a.kind] - rank[b.kind] || (b.date || "").localeCompare(a.date || "") || a.path.localeCompare(b.path));
  // legal pages: exact text, never redesigned (pages without platform content keep their exact main HTML)
  for (const p of site.pages) {
    const type = legalTypeOf(p.path, p.title);
    if (!type) continue;
    p.legal = type;
    if (!p.contentHtml && p.extract?.mainHtml) p.contentHtml = p.extract.mainHtml;
  }
  const legal = collectLegal(site);
  writeLegalRecord(opts.workDir, legal);
  if (legal.pages.length || legal.footer.lines.length)
    log(`Saved ${legal.pages.length} legal pages and ${legal.footer.lines.length} legal footer lines word for word.`);

  fs.writeFileSync(path.join(opts.workDir, "capture.json"), JSON.stringify(site, null, 2));
  // the knowledge tree: how the pages link to each other
  const graph = buildSiteGraph(site);
  fs.writeFileSync(path.join(opts.workDir, "site-graph.json"), JSON.stringify(graph, null, 2));
  log(`Mapped ${graph.stats.pages} pages and ${graph.stats.links} links (deepest page: ${graph.stats.maxDepth} clicks from home).`);
  return site;
}

/** .site-converter/legal.json plus one readable .txt per legal page (for review by a lawyer). */
export function writeLegalRecord(workDir: string, legal: LegalRecord): void {
  fs.writeFileSync(path.join(workDir, "legal.json"), JSON.stringify(legal, null, 2));
  const dir = path.join(workDir, "legal");
  fs.mkdirSync(dir, { recursive: true });
  for (const p of legal.pages) fs.writeFileSync(path.join(dir, `${pageId(p.path)}.txt`), `${p.title}\n${p.path}\n\n${p.text}\n`);
  if (legal.footer.lines.length) fs.writeFileSync(path.join(dir, "footer.txt"), `${legal.footer.lines.join("\n")}\n`);
}

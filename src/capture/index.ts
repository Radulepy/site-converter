import fs from "node:fs";
import path from "node:path";
import type { Browser, BrowserContext, Page } from "playwright-core";
import { launchBrowser } from "../core/browser.js";
import { downscalePng } from "../core/image.js";
import { readFromSources, type SourceItem } from "../sources/index.js";
import { extractPage } from "./extract.js";
import { resolveLanguage } from "./lang.js";
import { isCrawlable, LEGAL_PATH, normalizeUrl, pageId, readSitemaps, urlPath } from "./net.js";
import { detectTrackers, trackWeight } from "./weight.js";

export { LEGAL_PATH };

import type { CapturedPage, CapturedSite, PageExtract, Shot } from "./types.js";

export interface CaptureOptions {
  url: string;
  workDir: string;
  maxPages: number;
  onStatus?: (msg: string) => void;
}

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

  // 2) URL list: home → menu → WordPress pages → sitemap → posts
  log("Reading sitemaps…");
  const sitemapUrls = await readSitemaps(origin);
  const browser: Browser = await launchBrowser();
  const desktop: BrowserContext = await browser.newContext({ viewport: DESKTOP, deviceScaleFactor: 1, ignoreHTTPSErrors: true, locale: "en-US" });
  const mobile: BrowserContext = await browser.newContext({ viewport: MOBILE, deviceScaleFactor: 1, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true });

  const ordered: string[] = [];
  const SAMPLE_POSTS = 3; // posts share one layout: screenshot a few, import the rest from WordPress
  let postsQueued = 0;
  const add = (u?: string) => {
    if (!u || !isCrawlable(u, origin)) return;
    const p = urlPath(u);
    if (wpByPath.get(p)?.type === "post") {
      if (postsQueued >= SAMPLE_POSTS || ordered.some((o) => urlPath(o) === p)) return;
      postsQueued++;
    }
    const full = origin + encodeURI(p).replace(/%25/g, "%");
    if (!ordered.some((o) => urlPath(o) === p)) ordered.push(full);
  };
  add(start);

  try {
    let index = 0;
    const captureOne = async (u: string): Promise<CapturedPage | null> => {
      const p = urlPath(u);
      const id = pageId(p);
      const pageIdx = index++;
      const page = await desktop.newPage();
      const weight = trackWeight(page, new URL(origin).hostname);
      try {
        const resp = await page.goto(u, { waitUntil: "load", timeout: 45_000 });
        if (!resp || resp.status() >= 400) {
          site.skipped.push({ url: u, reason: `HTTP ${resp?.status() ?? "no response"}` });
          return null;
        }
        const finalPath = urlPath(page.url());
        if (finalPath !== p && ordered.some((o) => urlPath(o) === finalPath)) {
          site.skipped.push({ url: u, reason: `redirects to ${finalPath}` });
          return null;
        }
        await preparePage(page);
        const ex = (await page.evaluate(inBrowser(extractPage, pageIdx))) as unknown as PageExtract;
        if (pageIdx === 0) site.analytics = (await page.evaluate(inBrowser(findCookielessAnalytics)).catch(() => undefined)) as any;
        const dShot = await takeShots(page, shotsDir, `${id}.desktop`, DESKTOP, 1100, 5);
        const w8 = await weight.stop();
        if (pageIdx === 0) site.trackers = detectTrackers(w8.urls);
        const mp = await mobile.newPage();
        let mShot: Shot | undefined;
        try {
          await mp.goto(u, { waitUntil: "load", timeout: 45_000 });
          await preparePage(mp);
          mShot = await takeShots(mp, shotsDir, `${id}.mobile`, MOBILE, 1500, 3);
        } catch (e: any) {
          site.warnings.push(`Mobile screenshot failed for ${p}: ${e?.message || e}`);
        } finally {
          await mp.close();
        }
        const w = wpByPath.get(p);
        const cp: CapturedPage = {
          id,
          url: u,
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
    const home = await captureOne(start);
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
    site.tokens = hx.tokens;
    if (!wp.ok && hx.hints.length) site.platform = { name: hx.hints[0], evidence: hx.hints, wpRest: false };
    const builder = hx.hints.find((h) => ["elementor", "divi", "wpbakery", "gutenberg"].includes(h));
    if (builder) site.platform.pageBuilder = builder;
    if (hx.hints.includes("woocommerce")) site.warnings.push("WooCommerce shop detected: shop, cart and checkout pages are skipped (not supported yet).");

    site.nav.forEach((n) => add(n.href));
    for (const it of wp.items.filter((i) => i.type === "page")) add(it.link);
    for (const it of wp.items.filter((i) => i.type !== "page" && i.type !== "post")) add(it.link);
    sitemapUrls.forEach(add);
    for (const it of wp.items.filter((i) => i.type === "post")) add(it.link);
    hx.blocks.filter((b) => b.href).forEach((b) => add(b.href));
    hx.footer.links.forEach((l) => add(l.href));

    // legal pages (Impressum, privacy policy, terms…) must survive the page limit
    const others = ordered.filter((u) => urlPath(u) !== "/");
    const legal = others.filter((u) => LEGAL_PATH.test(urlPath(u)));
    const rest = [...legal, ...others.filter((u) => !legal.includes(u))].slice(0, Math.max(0, opts.maxPages - 1));
    const total = rest.length + 1;
    let done = 1;
    const queue = [...rest];
    const worker = async () => {
      while (queue.length) {
        const u = queue.shift()!;
        log(`Capturing pages ${done + 1}/${total}: ${urlPath(u)}`);
        const cp = await captureOne(u);
        if (cp) site.pages.push(cp);
        done++;
      }
    };
    await Promise.all([worker(), worker()]);
    const dropped = ordered.length - 1 - rest.length;
    if (dropped > 0)
      site.warnings.push(`${dropped} more pages were found but not captured (limit ${opts.maxPages}). Raise "maxPages" in settings to include them.`);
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
  fs.writeFileSync(path.join(opts.workDir, "capture.json"), JSON.stringify(site, null, 2));
  return site;
}

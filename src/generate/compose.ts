import fs from "node:fs";
import path from "node:path";
import { BRAND } from "../brand.js";
import { collectLegal, isLegalLine } from "../capture/legal.js";
import { downloadAssets } from "../capture/media.js";
import { LEGAL_PATH, urlPath } from "../capture/net.js";
import type { Block, CapturedPage, CapturedSite } from "../capture/types.js";
import type { Project } from "../core/project.js";
import { safeHref, sanitizeCss } from "../core/safety.js";
import { cleanHtml, escapeHtml, makeRewriter, type Rewriter, resolveRefs, sanitizeSpec } from "./content.js";
import type { Analysis, PageSpec } from "./spec.js";
import { ensureContrast, primaryFamily, type Theme } from "./theme.js";

/** Collect every asset URL the new site needs. */
function assetUrls(site: CapturedSite): string[] {
  const urls = new Set<string>();
  const add = (u?: string) => {
    if (u && /^https?:\/\//.test(u)) urls.add(u);
  };
  add(site.logo);
  add(site.favicon);
  for (const b of site.footer.badges ?? []) add(b.src); // e.g. ANPC SAL pictogram
  for (const p of site.pages) {
    add(p.image);
    p.extract?.blocks.forEach((b) => {
      if (b.tag === "image" || b.tag === "bg") add(b.src);
    });
    for (const m of (p.contentHtml || "").matchAll(/<img[^>]+?(?:src|data-src)="([^"]+)"/g)) add(new URL(m[1].replace(/&amp;/g, "&"), site.origin).href);
    for (const m of (p.contentHtml || "").matchAll(/srcset="([^"]+)"/g)) {
      const best = m[1]
        .split(",")
        .map((s) => s.trim().split(/\s+/))
        .map(([u, w]) => ({ u, w: parseInt(w, 10) || 0 }))
        .sort((a, b) => b.w - a.w)[0];
      if (best?.u) add(new URL(best.u.replace(/&amp;/g, "&"), site.origin).href);
    }
  }
  return [...urls];
}

export async function downloadSiteAssets(site: CapturedSite, project: Project, onProgress?: (msg: string) => void) {
  const media = await downloadAssets(assetUrls(site), project.publicDir, "media", (d, t) => onProgress?.(`Downloading images ${d}/${t}`));
  // fonts: only the families actually used for body/headings
  const used = new Set([primaryFamily(site.tokens?.bodyFont || ""), primaryFamily(site.tokens?.headingFont || "")].filter(Boolean));
  const faces = (site.tokens?.fontFaces || []).filter((f) => used.has(f.family)).slice(0, 8);
  const fonts = await downloadAssets(
    faces.map((f) => f.src),
    project.publicDir,
    "fonts",
    (d, t) => onProgress?.(`Downloading fonts ${d}/${t}`),
  );
  site.media = { ...media.map, ...fonts.map };
  const failed = [...media.failed, ...fonts.failed];
  if (failed.length) site.warnings.push(`${failed.length} images/fonts could not be downloaded (they keep pointing to the old site).`);
  const fontFaces = faces
    .filter((f) => fonts.map[f.src])
    .map((f) => ({
      family: f.family,
      src: fonts.map[f.src],
      weight: f.weight,
      style: f.style,
      format: f.format?.includes("woff2") ? "woff2" : f.format || "woff2",
    }));
  fs.writeFileSync(project.capturePath, JSON.stringify(site, null, 2));
  return { fontFaces, failed };
}

export function buildSiteJson(site: CapturedSite, theme: Theme, analysis: Analysis | null, siteUrl?: string) {
  const rw = makeRewriter(site);
  const legal = collectLegal(site);
  // menu from the AI, checked against the knowledge tree: no links to pages the site doesn't have
  const exists = existingTargets(site);
  const original = site.nav.map((n) => ({ label: n.label, href: rw.link(n.href) })).filter((n) => linkExists(n.href, exists));
  const proposed = (analysis?.nav ?? []).map((n) => ({ label: n.label, href: rw.link(n.href) })).filter((n) => linkExists(n.href, exists));
  const nav = proposed.length >= Math.min(2, original.length) && proposed.length ? proposed : original;
  const footerLinks = withLegalLinks(
    (analysis?.footer?.links ?? []).map((l) => ({ label: l.label, href: rw.link(l.href) })).filter((l) => linkExists(l.href, exists)),
    nav,
    site,
    rw,
  );
  return {
    name: analysis?.siteName || site.name,
    url: siteUrl || site.origin,
    lang: site.lang || "en",
    description: analysis?.description || site.description,
    logo: site.logo ? rw.media(site.logo) : null,
    favicon: site.favicon ? rw.media(site.favicon) : null,
    nav,
    footer: {
      // descriptive footer text from the AI, without legal lines (those are kept word for word below)
      text: analysis?.footer?.text ? escapeHtml(withoutLegalLines(analysis.footer.text, legal.footer.lines)) : "",
      links: footerLinks,
      social: [],
      // exact copies from the original footer: copyright, company and registration details, ANPC…
      legal: legal.footer.lines,
      badges: legal.footer.badges.map((b) => ({ href: safeHref(b.href), src: rw.media(b.src), alt: b.alt, width: b.w || undefined, height: b.h || undefined })),
    },
    business: {
      type: analysis?.business?.type || "Organization",
      name: analysis?.business?.name || analysis?.siteName || site.name,
      phone: analysis?.business?.phone || "",
      email: analysis?.business?.email || "",
      address: analysis?.business?.address || "",
    },
    // readable text (WCAG AA): only text colours are adjusted, brand colours stay
    theme: { ...theme, colors: readable(theme.colors), customCss: sanitizeCss(theme.customCss) },
    forms: { endpoint: "", provider: "" },
    // cookieless analytics found on the original site are kept; Google Analytics & co. are not (consent needed)
    analytics: site.analytics ? { ...site.analytics } : { provider: "", id: "" },
    // maps and videos load only after a click (GDPR); false = load immediately
    privacy: { consentEmbeds: true },
    // override any interface text, e.g. { "send": "Absenden" } (see src/lib/i18n.ts)
    strings: {},
    credit: true,
    generator: { name: BRAND.name, url: BRAND.repoUrl, author: BRAND.author, authorUrl: BRAND.authorUrl },
    source: { url: site.url, platform: site.platform.name, convertedAt: new Date().toISOString() },
  };
}

/** Turn a page spec (with {{refs}}) into final page JSON. */
export function pageJsonFromSpec(site: CapturedSite, page: CapturedPage, spec: PageSpec, problems: string[]) {
  const rw = makeRewriter(site);
  const blocks = new Map<string, Block>((page.extract?.blocks || []).map((b) => [b.id, b]));
  spec = assignAnchors(structuredClone(spec), page, blocks, linkedHashes(site, page.path));
  const resolved = sanitizeSpec(resolveRefs(spec, blocks, rw, problems), rw);
  for (const s of resolved.sections as any[]) {
    if (s.type === "contact") {
      const f = s.form as Block | undefined;
      if (f && typeof f === "object" && f.fields) {
        s.fields = f.fields.map((x) => ({ ...x, label: x.label || x.name }));
        s.submitLabel ||= f.submitLabel;
      }
      delete s.form;
    }
  }
  return baseJson(site, page, rw, { sections: resolved.sections, pageCss: scopeCss(sanitizeCss(resolved.pageCss), page.id) });
}

/** Pages without a visual spec: articles and simple pages use the cleaned WordPress HTML. */
/** Element ids that links anywhere on the site point to on this page (/#contact, #prices…). */
function linkedHashes(site: CapturedSite, pagePath: string): Set<string> {
  const out = new Set<string>();
  for (const p of site.pages)
    for (const l of p.extract?.links ?? []) {
      const i = l.href.indexOf("#");
      if (i < 0 || i === l.href.length - 1) continue;
      try {
        if (urlPath(l.href) === pagePath) out.add(decodeURIComponent(l.href.slice(i + 1)));
      } catch {
        /* bad URL */
      }
    }
  for (const a of site.pages.find((p) => p.path === pagePath)?.extract?.anchors ?? []) if (a.linked) out.add(a.id);
  return out;
}

/**
 * Menu links like "#services" (one-page sites) or "/#contact" must land on the right section of the new page:
 * each anchor the original page had is given to the section that starts where the anchor was.
 */
export function assignAnchors(spec: PageSpec, page: CapturedPage, blocks: Map<string, Block>, wanted: Set<string>): PageSpec {
  const anchors = (page.extract?.anchors ?? []).filter((a) => wanted.has(a.id)).sort((a, b) => a.y - b.y);
  if (!anchors.length || !spec.sections.length) return spec;
  const starts = spec.sections.map((s) => {
    const ys = [...JSON.stringify(s).matchAll(/\{\{\s*(p\d+\.b\d+)\s*\}\}/g)]
      .map((m) => blocks.get(m[1])?.rect.y)
      .filter((y): y is number => typeof y === "number");
    return ys.length ? Math.min(...ys) : null;
  });
  const sections = spec.sections as any[];
  const taken = new Set(sections.flatMap((s) => [s.anchor, ...(s.extraAnchors ?? [])]).filter(Boolean));
  for (const a of anchors) {
    if (taken.has(a.id)) continue;
    let idx = starts.findIndex((y) => y !== null && y >= a.y - 40);
    if (idx < 0) for (let i = starts.length - 1; i >= 0 && idx < 0; i--) if (starts[i] !== null && starts[i]! <= a.y) idx = i;
    if (idx < 0) continue;
    const s = sections[idx];
    // a long text section holding several blocks: the anchor goes right before the block it pointed to
    if (typeof s.html === "string" && starts[idx] !== null && starts[idx]! < a.y - 40 && /^[A-Za-z][\w:.-]{0,80}$/.test(a.id)) {
      const hit = [...s.html.matchAll(/\{\{\s*(p\d+\.b\d+)\s*\}\}/g)].find((m) => (blocks.get(m[1])?.rect.y ?? -1) >= a.y - 40);
      if (hit) {
        s.html = s.html.replace(hit[0], `<span id="${a.id}"></span>${hit[0]}`);
        taken.add(a.id);
        continue;
      }
    }
    if (!s.anchor) s.anchor = a.id;
    else s.extraAnchors = [...(s.extraAnchors ?? []), a.id];
    taken.add(a.id);
  }
  return spec;
}

export function pageJsonFromContent(site: CapturedSite, page: CapturedPage) {
  const rw = makeRewriter(site);
  if (page.kind === "archive") {
    // blog index: the page's own intro text (if any) + an automatic list of posts; never the rendered post feed
    const html = cleanHtml(page.contentHtml || "", rw);
    return baseJson(site, page, rw, {
      sections: [
        { type: "hero", variant: "simple", heading: page.title, align: "left", spacing: "sm" },
        ...(html.replace(/<[^>]+>/g, "").trim().length > 40 ? [{ type: "richtext", html }] : []),
        { type: "postList", columns: 3 },
      ],
    });
  }
  // legal pages: the exact text, including collapsed/hidden parts; flagged so chat edits leave them alone
  const html = cleanHtml(page.contentHtml || page.extract?.mainHtml || "", rw, { keepHidden: !!page.legal });
  if (page.legal)
    return baseJson(site, page, rw, {
      legal: page.legal,
      sections: [
        { type: "hero", variant: "simple", heading: page.title, align: "left", spacing: "sm" },
        { type: "richtext", html, width: "normal" },
      ],
    });
  if (page.kind === "post") return baseJson(site, page, rw, { html });
  return baseJson(site, page, rw, {
    sections: [
      { type: "hero", variant: "simple", heading: page.title, align: "left", spacing: "sm" },
      { type: "richtext", html, width: "normal" },
    ],
  });
}

function baseJson(site: CapturedSite, page: CapturedPage, rw: ReturnType<typeof makeRewriter>, extra: Record<string, unknown>) {
  const kind = page.kind === "contact" ? "page" : page.kind;
  return {
    id: page.id,
    path: page.path,
    kind,
    title: page.kind === "home" ? page.title || site.name : page.title,
    description: (page.description || "").slice(0, 300),
    image: page.image ? rw.media(page.image) : null,
    ...(page.date ? { date: page.date } : {}),
    ...(page.modified ? { modified: page.modified } : {}),
    ...(page.author ? { author: page.author } : {}),
    ...(page.categories?.length ? { categories: page.categories } : {}),
    ...(page.tags?.length ? { tags: page.tags } : {}),
    ...(page.excerpt ? { excerpt: escapeHtml(page.excerpt).slice(0, 300) } : {}),
    sourceUrl: page.url,
    ...extra,
  };
}

/** Prefix page CSS selectors with the page body class so it cannot leak into other pages. */
export function scopeCss(css: string | undefined, pageId: string): string | undefined {
  if (!css?.trim()) return undefined;
  const scope = `.page-${pageId}`;
  return css.replace(
    /(^|})\s*([^{}@]+)\{/g,
    (_, close, sel) =>
      `${close}${sel
        .split(",")
        .map((s: string) => {
          const t = s.trim();
          if (!t || t.startsWith(scope) || /^(html|:root)/.test(t)) return t;
          return t.startsWith("body") ? t.replace(/^body/, `body${scope}`) : `${scope} ${t}`;
        })
        .join(",")}{`,
  );
}

function readable<T extends object>(colors: T): T {
  const c = { ...colors } as Record<string, string>;
  ensureContrast(c);
  return c as T;
}

/** Footer text lines that are not legal notices (legal lines are rendered separately, verbatim). */
function withoutLegalLines(text: string, legalLines: string[]): string {
  const legal = new Set(legalLines.map((l) => l.toLowerCase().replace(/\s+/g, " ").trim()));
  return text
    .split(/\n+/)
    .filter((l) => !isLegalLine(l) && !legal.has(l.toLowerCase().replace(/\s+/g, " ").trim()))
    .join("\n")
    .trim();
}

const slashed = (p: string) => (p.endsWith("/") || /\.[a-z0-9]+$/i.test(p) ? p : `${p}/`);

/** Pages and in-page anchors the new site will have. */
function existingTargets(site: CapturedSite): { pages: Set<string>; anchors: Map<string, Set<string>> } {
  const anchors = new Map<string, Set<string>>();
  for (const p of site.pages) anchors.set(slashed(p.path), new Set((p.extract?.anchors ?? []).map((a) => a.id)));
  return { pages: new Set(site.pages.map((p) => slashed(p.path))), anchors };
}

/** Internal links must point to a page that exists (and, for "/#id", to an anchor that page had). */
function linkExists(href: string, t: ReturnType<typeof existingTargets>): boolean {
  if (!href.startsWith("/") || href.startsWith("//")) return true; // external, mailto:, tel:
  const [p, hash] = href.split("#");
  const page = slashed((p || "/").split("?")[0]);
  if (!t.pages.has(page)) return false;
  return !hash || (t.anchors.get(page)?.has(decodeURIComponent(hash)) ?? false);
}

/**
 * Legal pages (Impressum, privacy policy, terms) that the original footer linked to must stay reachable:
 * a model that "cleans up" the footer may drop them, which is a legal problem in the EU.
 */
function withLegalLinks(links: { label: string; href: string }[], nav: { href: string }[], site: CapturedSite, rw: Rewriter) {
  const have = new Set([...links, ...nav].map((l) => slashed(l.href.split("#")[0])));
  const exists = new Set(site.pages.map((p) => slashed(p.path)));
  const out = [...links];
  for (const l of site.footer.links) {
    const href = slashed(rw.link(l.href).split("#")[0]);
    if (!href.startsWith("/") || !LEGAL_PATH.test(href) || !exists.has(href) || have.has(href)) continue;
    out.push({ label: l.label, href });
    have.add(href);
  }
  return out;
}

/**
 * Redirects from old URLs to the new ones, for hosts that support them (Netlify/Cloudflare `_redirects`, Vercel `vercel.json`):
 * old WordPress image URLs (indexed by Google Images, linked from other sites) and the RSS feed.
 */
export function writeRedirects(project: Project, site: CapturedSite): number {
  const host = new URL(site.origin).host.replace(/^www\./, "");
  const rules = new Map<string, string>();
  for (const [orig, local] of Object.entries(site.media)) {
    try {
      const u = new URL(orig);
      if (u.host.replace(/^www\./, "") !== host || !local.startsWith("/")) continue;
      const from = decodeURI(u.pathname);
      if (from !== local && !/\s/.test(from)) rules.set(from, local);
    } catch {
      /* skip */
    }
  }
  // redirects the original server already had (old addresses that still have visitors and links)
  for (const r of site.redirects ?? []) if (r.from !== r.to && !/\s/.test(r.from)) rules.set(r.from, r.to);
  if (site.platform.wpRest || /wordpress/i.test(site.platform.name)) {
    rules.set("/feed/", "/rss.xml");
    rules.set("/feed", "/rss.xml");
  }
  const list = [...rules].slice(0, 1000);
  fs.mkdirSync(project.publicDir, { recursive: true });
  fs.writeFileSync(path.join(project.publicDir, "_redirects"), list.map(([a, b]) => `${a} ${b} 301`).join("\n") + (list.length ? "\n" : ""));
  fs.writeFileSync(
    path.join(project.publicDir, "vercel.json"),
    `${JSON.stringify({ redirects: list.map(([source, destination]) => ({ source, destination, permanent: true })) }, null, 2)}\n`,
  );
  return list.length;
}

export function writeProjectData(project: Project, siteJson: unknown, pages: any[]) {
  project.writeJson(project.siteJsonPath, siteJson);
  fs.mkdirSync(project.pagesDir, { recursive: true });
  for (const f of fs.readdirSync(project.pagesDir)) if (f.endsWith(".json")) fs.rmSync(path.join(project.pagesDir, f));
  for (const p of pages) project.writeJson(project.pageFile(p.id), p);
}

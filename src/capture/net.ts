import { BRAND } from "../brand.js";

export const USER_AGENT = `Mozilla/5.0 (compatible; ${BRAND.name}/0.1; +${BRAND.repoUrl})`;

export interface FetchResult {
  ok: boolean;
  status: number;
  url: string;
  headers: Headers;
  body: Buffer;
  text(): string;
  json(): any;
}

/**
 * fetch() that ALWAYS reads the full body (max `maxBytes`). Leaving a body unread can crash
 * Node's HTTP client on some servers, so callers get bytes, never a live stream.
 */
export async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 20_000, maxBytes = 30 * 1024 * 1024): Promise<FetchResult> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { redirect: "follow", ...init, headers: { "User-Agent": USER_AGENT, ...(init.headers || {}) }, signal: ac.signal });
    const chunks: Buffer[] = [];
    let size = 0;
    if (r.body) {
      const reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error("response too large");
        }
        chunks.push(Buffer.from(value));
      }
    }
    const body = Buffer.concat(chunks);
    return {
      ok: r.ok,
      status: r.status,
      url: r.url,
      headers: r.headers,
      body,
      text: () => body.toString("utf8"),
      json: () => JSON.parse(body.toString("utf8")),
    };
  } finally {
    clearTimeout(t);
  }
}

export function normalizeUrl(u: string): string {
  let s = u.trim();
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  const url = new URL(s);
  url.hash = "";
  return url.href;
}

/** Path with trailing slash, used as the page id/route. */
export function urlPath(u: string): string {
  const url = new URL(u);
  let p = decodeURI(url.pathname);
  if (!p.endsWith("/") && !/\.[a-z0-9]{2,5}$/i.test(p)) p += "/";
  return p;
}

const SKIP_PATH =
  /\/(wp-admin|wp-login|wp-json|feed|xmlrpc|cart|checkout|my-account|wp-content|wp-includes|cdn-cgi)(\/|$)|\/(tag|author|page)\/|\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|mp4|mp3|xml|txt|ics)$/i;

export function isCrawlable(u: string, origin: string): boolean {
  try {
    const url = new URL(u);
    const o = new URL(origin);
    if (url.host.replace(/^www\./, "") !== o.host.replace(/^www\./, "")) return false;
    // API calls, search results, comment replies and shop actions are not pages
    if (url.search && /[?&](p|page_id|s|replytocom|add-to-cart|rest_route)=/.test(url.search)) return false;
    return !SKIP_PATH.test(url.pathname);
  } catch {
    return false;
  }
}

export function pageId(path: string): string {
  if (path === "/") return "home";
  return (
    path
      .replace(/^\/|\/$/g, "")
      .replace(/[^a-zA-Z0-9\-_/]+/g, "-")
      .replace(/\//g, "__")
      .slice(0, 80) || "page"
  );
}

export async function readSitemaps(origin: string, limit = 500): Promise<string[]> {
  const found = new Set<string>();
  const queue: string[] = [];
  try {
    const robots = (await fetchWithTimeout(`${origin}/robots.txt`, {}, 10_000)).text();
    for (const m of robots.matchAll(/^sitemap:\s*(\S+)/gim)) queue.push(m[1]);
  } catch {
    /* ignore */
  }
  queue.push(`${origin}/wp-sitemap.xml`, `${origin}/sitemap_index.xml`, `${origin}/sitemap.xml`);
  const visited = new Set<string>();
  while (queue.length && visited.size < 25 && found.size < limit) {
    const sm = queue.shift()!;
    if (visited.has(sm)) continue;
    visited.add(sm);
    try {
      const r = await fetchWithTimeout(sm, {}, 15_000);
      if (!r.ok) continue;
      const xml = r.text();
      const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
      if (/<sitemapindex/i.test(xml)) {
        // skip taxonomy / user sitemaps
        locs.filter((l) => !/(taxonom|users|author|tag|category)/i.test(l)).forEach((l) => queue.push(l));
      } else {
        locs.forEach((l) => found.add(l));
      }
    } catch {
      /* ignore */
    }
  }
  return [...found];
}

/** Paths of legal pages a business site must keep (DE/AT Impressum, GDPR privacy policy, terms…). */
export const LEGAL_PATH =
  /(impressum|imprint|datenschutz|privacy|privacidad|confidentialitate|politica-de-confidentialitate|protectia-datelor|cookie|gdpr|rgpd|dsgvo|terms|termeni|conditii|agb|legal|mentions-legales|disclaimer|haftungsausschluss|widerruf)/i;

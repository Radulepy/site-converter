import type { SourceItem } from "../sources/types.js";
import { fetchWithTimeout } from "./net.js";

/** @deprecated use SourceItem */
export type WpItem = SourceItem & { status?: string };

export interface WpResult {
  ok: boolean;
  name?: string;
  description?: string;
  homeUrl?: string;
  items: WpItem[];
  skipped: { url: string; reason: string }[];
  pageForPosts?: string;
}

/** Post types that never contain public website pages, or contain private data. */
const DENY_TYPES = new Set([
  "attachment",
  "nav_menu_item",
  "wp_block",
  "wp_template",
  "wp_template_part",
  "wp_navigation",
  "wp_global_styles",
  "wp_font_family",
  "wp_font_face",
  "feedback",
  "jetpack_form",
  "flamingo_inbound",
  "flamingo_contact",
  "wpcf7_contact_form",
  "elementor_library",
  "e-landing-page",
  "elementor_snippet",
  "et_pb_layout",
  "oembed_cache",
  "user_request",
  "customize_changeset",
  "shop_order",
  "shop_coupon",
  "shop_order_refund",
  "product_variation",
  "wpforms",
  "wpforms_entries",
  "acf-field-group",
  "acf-field",
]);

const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(
      /&(amp|quot|apos|lt|gt|nbsp|hellip|ndash|mdash|rsquo|lsquo|rdquo|ldquo);/g,
      (_, e) =>
        (
          ({
            amp: "&",
            quot: '"',
            apos: "'",
            lt: "<",
            gt: ">",
            nbsp: " ",
            hellip: "…",
            ndash: "–",
            mdash: "—",
            rsquo: "’",
            lsquo: "‘",
            rdquo: "”",
            ldquo: "“",
          }) as any
        )[e],
    );
const stripTags = (s: string) =>
  decode(s.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

/**
 * GET JSON from the WordPress API. Busy servers fail now and then (timeouts, 429 rate limits, 5xx):
 * those are retried twice with a pause; 401/403/404 are final answers and are not retried.
 */
async function getJson(url: string): Promise<{ status: number; data?: any; totalPages?: number }> {
  let status = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, attempt * 1000));
    try {
      const r = await fetchWithTimeout(url, { headers: { Accept: "application/json" } }, 30_000);
      status = r.status;
      if (r.ok) return { status, data: r.json(), totalPages: Number(r.headers.get("x-wp-totalpages") || "1") };
      if (status !== 429 && status < 500) return { status };
    } catch {
      status = 0; // network error, timeout or invalid JSON: try again
    }
  }
  return { status };
}

export async function detectWpRest(origin: string): Promise<{ api?: string; name?: string; description?: string; homeUrl?: string }> {
  for (const api of [`${origin}/wp-json`, `${origin}/?rest_route=`]) {
    const r = await getJson(`${api}/`);
    if (r.status === 200 && r.data && Array.isArray(r.data.namespaces) && r.data.namespaces.includes("wp/v2")) {
      return { api, name: decode(r.data.name || ""), description: decode(r.data.description || ""), homeUrl: r.data.home || r.data.url };
    }
  }
  return {};
}

const sameHost = (a: string, b: string) => {
  try {
    return new URL(a).host.replace(/^www\./, "") === new URL(b).host.replace(/^www\./, "");
  } catch {
    return false;
  }
};

const route = (api: string, path: string, query = "") =>
  api.endsWith("rest_route=") ? `${api}${path}${query ? "&" + query : ""}` : `${api}${path}${query ? "?" + query : ""}`;

async function fetchAll(api: string, path: string, query: string, skipped: WpResult["skipped"], label: string, max = 500): Promise<any[]> {
  const out: any[] = [];
  for (let page = 1; page <= 50; page++) {
    const r = await getJson(route(api, path, `${query}&per_page=50&page=${page}`));
    if (r.status === 401 || r.status === 403) {
      skipped.push({ url: route(api, path), reason: `${label}: private (${r.status}), skipped` });
      break;
    }
    if (r.status === 400 && page > 1) break; // past last page
    if (r.status !== 200 || !Array.isArray(r.data)) {
      if (page === 1) skipped.push({ url: route(api, path), reason: `${label}: could not read (HTTP ${r.status || "error"})` });
      break;
    }
    out.push(...r.data);
    if (out.length >= max || page >= (r.totalPages || 1)) break;
  }
  return out;
}

export async function readWordPress(origin: string, maxItems: number): Promise<WpResult> {
  const skipped: WpResult["skipped"] = [];
  const info = await detectWpRest(origin);
  if (!info.api) return { ok: false, items: [], skipped };
  const api = info.api;

  // Terms for readable category/tag names
  const termNames = new Map<number, string>();
  for (const tax of ["categories", "tags"]) {
    const terms = await fetchAll(api, `/wp/v2/${tax}`, "_fields=id,name", skipped, tax, 300);
    terms.forEach((t) => termNames.set(t.id, decode(t.name)));
  }

  // Which post types are public and readable?
  const typesRes = await getJson(route(api, "/wp/v2/types"));
  const types: { slug: string; rest_base: string; name: string }[] = [];
  if (typesRes.status === 200 && typesRes.data) {
    for (const t of Object.values<any>(typesRes.data)) {
      if (!t?.rest_base || DENY_TYPES.has(t.slug) || t.slug.startsWith("wp_")) continue;
      types.push({ slug: t.slug, rest_base: t.rest_base, name: decode(t.name || t.slug) });
    }
  } else {
    types.push({ slug: "page", rest_base: "pages", name: "Pages" }, { slug: "post", rest_base: "posts", name: "Posts" });
  }
  // pages first, then posts, then custom types
  types.sort((a, b) => (a.slug === "page" ? -2 : a.slug === "post" ? -1 : 0) - (b.slug === "page" ? -2 : b.slug === "post" ? -1 : 0));

  const items: WpItem[] = [];
  for (const t of types) {
    if (items.length >= maxItems) break;
    const raw = await fetchAll(api, `/wp/v2/${t.rest_base}`, "_embed=author,wp:featuredmedia&status=publish", skipped, t.name, maxItems - items.length);
    for (const it of raw) {
      if (it.status && it.status !== "publish") continue;
      if (!it.link || !sameHost(it.link, origin)) continue;
      const media = it._embedded?.["wp:featuredmedia"]?.[0];
      const y = it.yoast_head_json || {};
      items.push({
        type: t.slug,
        id: it.id,
        link: it.link,
        slug: it.slug,
        title: decode(it.title?.rendered || it.slug || ""),
        date: it.date_gmt ? it.date_gmt + "Z" : it.date,
        modified: it.modified_gmt ? it.modified_gmt + "Z" : it.modified,
        contentHtml: it.content?.rendered || "",
        excerpt: it.excerpt?.rendered ? stripTags(it.excerpt.rendered).replace(/\s*\[…\]|\s*Continue reading.*$/i, "") : undefined,
        featuredImage: media?.source_url,
        author: it._embedded?.author?.[0]?.name,
        categories: (it.categories || []).map((id: number) => termNames.get(id)).filter(Boolean),
        tags: (it.tags || []).map((id: number) => termNames.get(id)).filter(Boolean),
        seoTitle: y.title ? decode(y.title) : undefined,
        seoDescription: y.description ? decode(y.description) : y.og_description ? decode(y.og_description) : undefined,
        ogImage: y.og_image?.[0]?.url,
        status: it.status,
      });
    }
  }
  return { ok: true, name: info.name, description: info.description, homeUrl: info.homeUrl, items, skipped };
}

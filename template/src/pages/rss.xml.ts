import { absoluteUrl, pages, site } from "../lib/data";

// RSS feed of the blog posts (WordPress's /feed/ redirects here on hosts that support redirects).
const esc = (s: unknown) =>
  String(s ?? "").replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c] as string);
const text = (html?: string) => (html || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

export function GET() {
  const posts = pages
    .filter((p) => p.kind === "post" && !p.noindex)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .slice(0, 30);
  const items = posts
    .map((p) => {
      const url = absoluteUrl(p.path);
      const date = p.date ? `<pubDate>${new Date(p.date).toUTCString()}</pubDate>` : "";
      return `<item><title>${esc(p.title)}</title><link>${esc(url)}</link><guid isPermaLink="true">${esc(url)}</guid>${date}<description>${esc(text(p.excerpt || p.description))}</description></item>`;
    })
    .join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${esc(site.name)}</title><link>${esc(absoluteUrl("/"))}</link><description>${esc(site.description)}</description><language>${esc(site.lang || "en")}</language>${items}</channel></rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}

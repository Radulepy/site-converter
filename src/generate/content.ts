import * as cheerio from "cheerio";
import type { Block, CapturedSite } from "../capture/types.js";
import { HREF_FIELDS, HTML_FIELDS, SRC_FIELDS, safeHref, safeSrc } from "../core/safety.js";

/** Tags kept from WordPress post/page HTML. Classes are kept only for WordPress block layout (styled by wp-blocks.css). */
const KEEP_TAGS = new Set([
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "a",
  "strong",
  "b",
  "em",
  "i",
  "br",
  "blockquote",
  "cite",
  "figure",
  "figcaption",
  "img",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "div",
  "span",
  "hr",
  "code",
  "pre",
  "sup",
  "sub",
  "iframe",
  "video",
  "source",
  "details",
  "summary",
  "mark",
  "small",
]);
const KEEP_CLASS =
  /^(wp-block-[a-z0-9_-]+|align(left|right|center|wide|full)|has-text-align-(left|center|right)|is-layout-(flex|grid|constrained)|is-stacked-on-mobile|has-media-on-the-right|is-vertically-aligned-[a-z]+|columns-\d|is-cropped|wp-element-button|is-style-[a-z0-9-]+|has-[a-z0-9-]+-(background-)?color|has-background|has-dim-\d+|is-provider-[a-z]+|is-type-video)$/;
const SAFE_ID = /^[A-Za-z][\w:.-]{0,80}$/;
/** ids the template uses itself */
const RESERVED_IDS = new Set(["main", "__root"]);

/** Embeds allowed in generated sites (privacy-friendly hosts only). */
export const SAFE_IFRAME =
  /^(https:)?\/\/(www\.)?(youtube(-nocookie)?\.com|player\.vimeo\.com|www\.google\.com\/maps|maps\.google\.|openstreetmap\.org\/export\/embed|open\.spotify\.com|w\.soundcloud\.com)/;

/** "video" | "map" | "embed": decides the placeholder button text in the template. */
export function embedKind(src: string): "video" | "map" | "embed" {
  if (/youtube|vimeo/.test(src)) return "video";
  if (/google\.[a-z.]+\/maps|maps\.google|openstreetmap/.test(src)) return "map";
  return "embed";
}

/**
 * Click-to-load placeholder instead of an iframe (GDPR: nothing is loaded from YouTube/Google until the visitor clicks).
 * The template's embed loader adds the localized button and privacy note; site.json → privacy.consentEmbeds: false loads them directly.
 */
export function embedPlaceholder(src: string, title = ""): string {
  const kind = embedKind(src);
  return `<div class="sc-embed sc-embed-${kind}" data-src="${escapeHtml(src)}" data-kind="${kind}" data-title="${escapeHtml(title)}"></div>`;
}

export interface Rewriter {
  media(url: string): string;
  link(href: string): string;
}

export function makeRewriter(site: Pick<CapturedSite, "origin" | "media">): Rewriter {
  const origin = site.origin;
  const host = new URL(origin).host.replace(/^www\./, "");
  return {
    media(url: string) {
      if (!url) return url;
      if (url.startsWith("/media/") || url.startsWith("/fonts/")) return url; // already local
      try {
        url = new URL(url, origin).href;
      } catch {
        return safeSrc(url);
      }
      return safeSrc(site.media[url] || url);
    },
    link(href: string) {
      if (!href) return href;
      // javascript:, data:, vbscript: … never survive (untrusted source site and AI output)
      if (safeHref(href) === "#") return "#";
      if (/^(mailto|tel|sms):/i.test(href.trim())) return href.trim();
      try {
        const u = new URL(href, origin);
        if (u.host.replace(/^www\./, "") === host) {
          if (/\.(jpe?g|png|gif|webp|svg|pdf|docx?|zip)$/i.test(u.pathname) && site.media[u.href]) return site.media[u.href];
          return safeDecode(u.pathname) + u.search + u.hash;
        }
        return safeHref(u.href);
      } catch {
        return safeHref(href);
      }
    },
  };
}

/** decodeURI that never throws on malformed escapes (e.g. "%E0%A4%A"). */
function safeDecode(p: string): string {
  try {
    return decodeURI(p);
  } catch {
    return p;
  }
}

/** Clean WordPress HTML: drop scripts/styles/attributes, keep layout classes, rewrite media + internal links. */
export function cleanHtml(html: string, rw: Rewriter, opts: { keepHidden?: boolean } = {}): string {
  if (!html) return "";
  const $ = cheerio.load(`<div id="__root">${html}</div>`, null, false);
  $("script, style, noscript, link, meta, form, input, button, select, textarea, svg, canvas, object, embed").remove();
  // hidden parts are dropped, except on legal pages (collapsed sections of terms are still part of the text)
  if (!opts.keepHidden) $("[style*='display:none'], [hidden]").remove();
  $("#__root *").each((_, el) => {
    const node = el as any;
    const tag = String(node.tagName || "").toLowerCase();
    const $el = $(node);
    if (!KEEP_TAGS.has(tag)) {
      $el.replaceWith($el.contents());
      return;
    }
    const attrs = { ...(node.attribs || {}) } as Record<string, string>;
    // an existing click-to-load placeholder (e.g. in HTML coming back from a chat edit): keep it if its source is allowed
    if (tag === "div" && /(^|\s)sc-embed(\s|$)/.test(attrs.class || "")) {
      const src = attrs["data-src"] || "";
      if (SAFE_IFRAME.test(src)) $el.replaceWith(embedPlaceholder(src, attrs["data-title"] || ""));
      else $el.remove();
      return;
    }
    for (const a of Object.keys(attrs)) $el.removeAttr(a);
    // ids are link targets (tables of contents, "#section" links): keep safe ones
    const anchorId = attrs.id || (tag === "a" ? attrs.name : "");
    if (anchorId && SAFE_ID.test(anchorId) && !RESERVED_IDS.has(anchorId)) $el.attr("id", anchorId);
    const classes = (attrs.class || "").split(/\s+/).filter((c) => KEEP_CLASS.test(c));
    if (classes.length) $el.attr("class", classes.join(" "));
    if (tag === "a" && attrs.href) $el.attr("href", rw.link(attrs.href));
    if (tag === "a" && attrs.target === "_blank") $el.attr("target", "_blank").attr("rel", "noopener");
    if (tag === "img") {
      const best = (attrs.srcset || "")
        .split(",")
        .map((s) => s.trim().split(/\s+/))
        .map(([u, w]) => ({ u, w: parseInt(w, 10) || 0 }))
        .sort((x, y) => y.w - x.w)[0];
      const src = attrs["data-src"] || attrs["data-lazy-src"] || best?.u || attrs.src;
      if (!src || src.startsWith("data:")) {
        $el.remove();
        return;
      }
      $el
        .attr("src", rw.media(src))
        .attr("alt", attrs.alt || "")
        .attr("loading", "lazy")
        .attr("decoding", "async");
      if (attrs.width && attrs.height) $el.attr("width", attrs.width).attr("height", attrs.height);
    }
    if (tag === "iframe") {
      // privacy-enhanced YouTube player (no cookies until playback)
      const src = (attrs.src || attrs["data-src"] || "").replace(/^(https?:)?\/\/(www\.)?youtube\.com\/embed\//, "https://www.youtube-nocookie.com/embed/");
      if (SAFE_IFRAME.test(src)) $el.replaceWith(embedPlaceholder(src.startsWith("//") ? `https:${src}` : src, attrs.title || ""));
      else $el.remove();
      return;
    }
    if ((tag === "td" || tag === "th") && attrs.colspan) $el.attr("colspan", attrs.colspan);
    if (tag === "video" && attrs.src) $el.attr("src", rw.media(attrs.src)).attr("controls", "");
    if (tag === "source" && attrs.src) $el.attr("src", rw.media(attrs.src)).attr("type", attrs.type || "");
    if (tag === "details" && "open" in attrs) $el.attr("open", "");
  });
  // WordPress oEmbed placeholders: a bare YouTube URL inside the embed wrapper → iframe
  $("figure.wp-block-embed .wp-block-embed__wrapper").each((_, el) => {
    const t = $(el).text().trim();
    const yt = /(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{6,})/.exec(t);
    if (yt) $(el).html(embedPlaceholder(`https://www.youtube-nocookie.com/embed/${yt[1]}`, "YouTube video"));
  });
  $("p").each((_, el) => {
    if (!$(el).text().trim() && !$(el).find("img,iframe,.sc-embed").length) $(el).remove();
  });
  return ($("#__root").html() || "").replace(/\n{2,}/g, "\n").trim();
}

/** Resolve {{blockId}} references in an AI/rules spec into real content. Reports unknown refs. */
export function resolveRefs<T>(spec: T, blocks: Map<string, Block>, rw: Rewriter, problems: string[]): T {
  const textOf = (b: Block, asHtml: boolean): string => {
    switch (b.tag) {
      case "image":
      case "bg":
        return rw.media(b.src || "");
      case "embed":
        return b.src || "";
      case "heading":
      case "caption":
      case "button":
      case "link":
        return b.text || "";
      default:
        return asHtml ? rewriteInlineLinks(b.html || escapeHtml(b.text || ""), rw) : b.text || "";
    }
  };
  const walk = (v: any, key?: string): any => {
    if (typeof v === "string") {
      const only = /^\s*\{\{\s*([\w.]+)\s*\}\}\s*$/.exec(v);
      if (only) {
        const b = blocks.get(only[1]);
        if (!b) {
          problems.push(`unknown reference ${only[1]}`);
          return "";
        }
        if (b.tag === "form" && key === "form") return b; // handled by compose
        if (b.tag === "button" && key === "href") return b.href ? rw.link(b.href) : "#";
        const htmlKeys = new Set(["html", "text", "intro", "a", "quote"]);
        // a map/video block inside text: a click-to-load embed, never the raw URL as text
        if (b.tag === "embed" && htmlKeys.has(key || "")) return b.src && SAFE_IFRAME.test(b.src) ? embedPlaceholder(b.src) : "";
        const out = textOf(b, htmlKeys.has(key || ""));
        if ((b.tag === "text" || b.tag === "list" || b.tag === "quote" || b.tag === "table") && key === "html" && !/^<(p|ul|ol|blockquote|table)/.test(out))
          return `<p>${out}</p>`;
        return out;
      }
      return v.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, id) => {
        const b = blocks.get(id);
        if (!b) {
          problems.push(`unknown reference ${id}`);
          return "";
        }
        if (b.tag === "embed") return key === "html" && b.src && SAFE_IFRAME.test(b.src) ? embedPlaceholder(b.src) : key === "html" ? "" : b.src || "";
        const out = textOf(b, true);
        if (key === "html" && b.tag === "text" && !/^<(p|ul|ol|blockquote|table)/.test(out)) return `<p>${out}</p>`;
        if (key === "html" && b.tag === "heading")
          return `<h${Math.max(2, Math.min(4, b.level || 2))}>${escapeHtml(out)}</h${Math.max(2, Math.min(4, b.level || 2))}>`;
        if (key === "html" && b.tag === "image") return `<figure><img src="${out}" alt="${escapeHtml(b.alt || "")}" loading="lazy"></figure>`;
        return out;
      });
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === "object") {
      const o: any = {};
      for (const [k, x] of Object.entries(v)) o[k] = walk(x, k);
      if (typeof o.href === "string" && o.href && !o.href.startsWith("{{")) o.href = rw.link(o.href);
      return o;
    }
    return v;
  };
  return walk(spec);
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function rewriteInlineLinks(html: string, rw: Rewriter): string {
  return html.replace(/href="([^"]+)"/g, (_, h) => `href="${rw.link(h.replace(/&amp;/g, "&"))}"`);
}

/**
 * Final safety pass over page/section JSON before it is written: sanitizes HTML fields, links,
 * media sources and embeds. Applied to AI output, rules output and chat edits alike.
 */
export function sanitizeSpec<T>(value: T, rw: Rewriter): T {
  const walk = (v: unknown, key?: string): unknown => {
    if (typeof v === "string") {
      if (key && HTML_FIELDS.has(key) && /[<&]/.test(v)) return cleanHtml(v, rw);
      if (key === "embedUrl" || key === "mapEmbed") return SAFE_IFRAME.test(v) ? v : "";
      if (key && HREF_FIELDS.has(key)) return rw.link(v);
      if (key && SRC_FIELDS.has(key)) return rw.media(v);
      return v;
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === "object") {
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) o[k] = walk(x, k);
      return o;
    }
    return v;
  };
  return walk(value) as T;
}

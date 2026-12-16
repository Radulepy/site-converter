import fs from "node:fs";
import path from "node:path";
import * as cheerio from "cheerio";
import type { Project } from "../core/project.js";

export interface AuditIssue {
  page: string;
  level: "error" | "warn";
  message: string;
}

export interface AuditResult {
  pages: number;
  issues: AuditIssue[];
  /** Internal links that lead to a page the new site doesn't have (404) */
  brokenLinks: { href: string; from: string[] }[];
  /** Links to "#something" that doesn't exist on the target page (menus of one-page sites, tables of contents) */
  brokenAnchors: { href: string; from: string[] }[];
}

function htmlFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) htmlFiles(p, out);
    else if (e.name.endsWith(".html")) out.push(p);
  }
  return out;
}

function pagePathOf(dist: string, file: string): string {
  const rel = path.relative(dist, file).split(path.sep).join("/");
  return rel === "index.html" ? "/" : `/${rel.replace(/(^|\/)index\.html$/, "/")}`;
}

/** Does `href` (site-relative) exist in the build? */
function existsInDist(dist: string, href: string): boolean {
  let p: string;
  try {
    p = decodeURI(href.split("#")[0].split("?")[0]);
  } catch {
    p = href;
  }
  if (!p || p === "/") return fs.existsSync(path.join(dist, "index.html"));
  const target = path.join(dist, p);
  if (!path.relative(dist, target).startsWith("..")) {
    if (fs.existsSync(target) && fs.statSync(target).isFile()) return true;
    if (fs.existsSync(path.join(target, "index.html"))) return true;
    if (fs.existsSync(`${target.replace(/[\\/]$/, "")}.html`)) return true;
  }
  return false;
}

/**
 * Static checks on the built site (no network): what Google and Lighthouse would flag.
 * Runs on dist/ after the final build.
 */
export function auditSite(project: Project): AuditResult {
  const dist = project.distDir;
  const issues: AuditIssue[] = [];
  const broken = new Map<string, Set<string>>();
  const ids = new Map<string, Set<string>>();
  const hashLinks: { from: string; target: string; id: string; href: string }[] = [];
  const files = htmlFiles(dist).filter((f) => !/[\\/]404(\.html|[\\/]index\.html)$/.test(f));
  for (const file of files) {
    const page = pagePathOf(dist, file);
    const $ = cheerio.load(fs.readFileSync(file, "utf8"));
    const add = (level: AuditIssue["level"], message: string) => issues.push({ page, level, message });
    const noindex = /noindex/i.test($('meta[name="robots"]').attr("content") || "");

    if (!$("html").attr("lang")) add("error", "Missing page language (<html lang>).");
    if (!noindex) {
      const title = $("title").first().text().trim();
      if (!title) add("error", "Missing page title.");
      else if (title.length > 65) add("warn", `Title is ${title.length} characters; Google shows about 60.`);
      const desc = ($('meta[name="description"]').attr("content") || "").trim();
      if (!desc) add("warn", "Missing meta description (the text shown under the title in Google).");
      else if (desc.length > 170) add("warn", `Meta description is ${desc.length} characters; keep it under 160.`);
      const h1 = $("h1").length;
      if (h1 === 0) add("warn", "No main heading (h1).");
      else if (h1 > 1) add("warn", `${h1} main headings (h1); use one per page.`);
    }
    const noAlt = $("img:not([alt])").length;
    if (noAlt) add("warn", `${noAlt} image${noAlt > 1 ? "s" : ""} without alt text.`);

    ids.set(
      page,
      new Set(
        $("[id]")
          .map((_, el) => $(el).attr("id"))
          .get(),
      ),
    );
    $("a[href*='#']").each((_, a) => {
      const href = $(a).attr("href") || "";
      const i = href.indexOf("#");
      const id = href.slice(i + 1);
      if (!id || id === "main" || href.startsWith("//") || /^[a-z]+:/i.test(href)) return;
      let target = page;
      if (i > 0) {
        try {
          target = decodeURI(new URL(href.slice(0, i), `http://site.local${page}`).pathname);
          if (!target.endsWith("/") && !/\.[a-z0-9]{2,5}$/i.test(target)) target += "/";
        } catch {
          return;
        }
      }
      try {
        hashLinks.push({ from: page, target, id: decodeURIComponent(id), href });
      } catch {
        hashLinks.push({ from: page, target, id, href });
      }
    });
    $("a[href]").each((_, a) => {
      const href = $(a).attr("href") || "";
      if (!href.startsWith("/") || href.startsWith("//")) return;
      if (existsInDist(dist, href)) return;
      const key = href.split("#")[0];
      if (!broken.has(key)) broken.set(key, new Set());
      broken.get(key)!.add(page);
    });
  }
  const brokenLinks = [...broken].map(([href, from]) => ({ href, from: [...from].slice(0, 10) })).sort((a, b) => b.from.length - a.from.length);
  const anchorMap = new Map<string, Set<string>>();
  for (const h of hashLinks) {
    const targetIds = ids.get(h.target);
    if (!targetIds || targetIds.has(h.id)) continue; // missing pages are reported as broken links
    if (!anchorMap.has(h.href)) anchorMap.set(h.href, new Set());
    anchorMap.get(h.href)!.add(h.from);
  }
  const brokenAnchors = [...anchorMap].map(([href, from]) => ({ href, from: [...from].slice(0, 10) }));
  return { pages: files.length, issues, brokenLinks, brokenAnchors };
}

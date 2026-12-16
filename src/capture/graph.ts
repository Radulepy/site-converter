import { isCrawlable, LEGAL_PATH, urlPath } from "./net.js";
import type { CapturedSite, MenuItem } from "./types.js";

/**
 * The site's knowledge tree: every page, every internal link between pages (and where on the page it sits),
 * click depth from the homepage, the URL hierarchy, orphans, redirects and outbound domains.
 * Built from the capture (no network); saved as .site-converter/site-graph.json, shown in the report,
 * given to the AI as context, and used after the build to check that the new site keeps the same links.
 */

export type NodeStatus = "captured" | "imported" | "not-captured" | "failed";

export interface GraphNode {
  path: string;
  title: string;
  kind: string;
  status: NodeStatus;
  /** Clicks from the homepage following links (null: no link leads here) */
  depth: number | null;
  /** Distinct pages linking here */
  inbound: number;
  /** Distinct internal pages this page links to */
  outbound: number;
  inNav: boolean;
  inFooter: boolean;
  legal: boolean;
  /** Parent in the URL hierarchy (/servicii/terapie/ → /servicii/) */
  parent: string | null;
  /** Desktop screenshot of the original */
  screenshot?: string;
}

export interface GraphEdge {
  from: string;
  to: string;
  /** nav | header | content | aside | footer */
  area: string;
  text: string;
}

export interface TreeNode {
  segment: string;
  path: string;
  /** set when a page exists at this path */
  title?: string;
  status?: NodeStatus;
  children: TreeNode[];
}

export interface SiteGraph {
  origin: string;
  onePage: boolean;
  stats: { pages: number; captured: number; links: number; maxDepth: number; orphans: number; deep: number; redirects: number; externalDomains: number };
  nodes: GraphNode[];
  edges: GraphEdge[];
  tree: TreeNode;
  menu: MenuItem[];
  /** Pages no link leads to (only in a sitemap or the platform API) */
  orphans: string[];
  /** Pages more than 3 clicks from the homepage (harder to find for visitors and Google) */
  deep: string[];
  redirects: { from: string; to: string }[];
  external: { host: string; links: number }[];
  /** One-page sites: in-page anchors and the menu labels pointing to them */
  anchors: { id: string; y: number; label?: string }[];
}

const slash = (p: string) => (p.endsWith("/") || /\.[a-z0-9]{2,5}$/i.test(p) ? p : `${p}/`);

export function buildSiteGraph(site: CapturedSite): SiteGraph {
  const host = new URL(site.origin).host.replace(/^www\./, "");
  const nodes = new Map<string, GraphNode>();
  const add = (path: string, init: Partial<GraphNode>) => {
    const prev = nodes.get(path);
    if (prev) {
      Object.assign(prev, Object.fromEntries(Object.entries(init).filter(([, v]) => v !== undefined)));
      return prev;
    }
    const n: GraphNode = {
      path,
      title: "",
      kind: "page",
      status: "not-captured",
      depth: null,
      inbound: 0,
      outbound: 0,
      inNav: false,
      inFooter: false,
      legal: LEGAL_PATH.test(path),
      parent: null,
      ...init,
    };
    nodes.set(path, n);
    return n;
  };

  for (const p of site.pages)
    add(slash(p.path), {
      title: p.title,
      kind: p.kind,
      status: p.extract ? "captured" : "imported",
      screenshot: p.shots?.desktop?.full,
      legal: LEGAL_PATH.test(p.path) || undefined,
    });
  for (const path of site.crawl?.notCaptured ?? []) add(slash(path), {});
  for (const s of site.skipped) {
    try {
      if (!isCrawlable(s.url, site.origin) || /redirects to/.test(s.reason)) continue;
      const p = slash(urlPath(s.url));
      if (!nodes.has(p)) add(p, { status: "failed", title: s.reason }); // never overwrite a page that was captured
    } catch {
      /* not a URL */
    }
  }

  // edges + outbound domains
  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  const external = new Map<string, number>();
  const anchorLabels = new Map<string, string>();
  for (const p of site.pages) {
    const from = slash(p.path);
    for (const l of p.extract?.links ?? []) {
      let u: URL;
      try {
        u = new URL(l.href);
      } catch {
        continue;
      }
      if (!/^https?:$/.test(u.protocol)) continue;
      if (u.host.replace(/^www\./, "") !== host) {
        external.set(u.host, (external.get(u.host) ?? 0) + 1);
        continue;
      }
      if (!isCrawlable(l.href, site.origin)) continue;
      const to = slash(urlPath(l.href));
      if (to === from) {
        // menu labels win over buttons ("Contact" rather than "Book a session")
        const id = decodeURIComponent(u.hash.slice(1));
        if (u.hash.length > 1 && from === "/" && (!anchorLabels.has(id) || l.area === "nav")) anchorLabels.set(id, l.text);
        continue;
      }
      const key = `${from}>${to}>${l.area}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ from, to, area: l.area, text: l.text });
      const target = add(to, {});
      if (l.area === "nav" || l.area === "header") target.inNav = true;
      if (l.area === "footer") target.inFooter = true;
    }
  }

  // inbound / outbound (distinct pages)
  const inSets = new Map<string, Set<string>>();
  const outSets = new Map<string, Set<string>>();
  for (const e of edges) {
    if (!inSets.has(e.to)) inSets.set(e.to, new Set());
    inSets.get(e.to)!.add(e.from);
    if (!outSets.has(e.from)) outSets.set(e.from, new Set());
    outSets.get(e.from)!.add(e.to);
  }
  for (const n of nodes.values()) {
    n.inbound = inSets.get(n.path)?.size ?? 0;
    n.outbound = outSets.get(n.path)?.size ?? 0;
  }

  // click depth: breadth-first from the homepage over the links
  const home = nodes.get("/");
  if (home) {
    home.depth = 0;
    const queue = ["/"];
    while (queue.length) {
      const cur = queue.shift()!;
      const d = nodes.get(cur)!.depth!;
      for (const next of outSets.get(cur) ?? []) {
        const n = nodes.get(next)!;
        if (n.depth === null) {
          n.depth = d + 1;
          queue.push(next);
        }
      }
    }
  }

  // URL hierarchy
  const tree: TreeNode = { segment: "/", path: "/", children: [] };
  const sorted = [...nodes.values()].sort((a, b) => a.path.localeCompare(b.path));
  for (const n of sorted) {
    if (n.path === "/") {
      tree.title = n.title;
      tree.status = n.status;
      continue;
    }
    const parts = n.path.split("/").filter(Boolean);
    let cur = tree;
    let prefix = "/";
    for (const part of parts) {
      prefix += `${part}/`;
      let child = cur.children.find((c) => c.segment === part);
      if (!child) {
        child = { segment: part, path: prefix, children: [] };
        cur.children.push(child);
      }
      cur = child;
    }
    cur.title = n.title;
    cur.status = n.status;
    const parentPath = parts.length > 1 ? `/${parts.slice(0, -1).join("/")}/` : "/";
    n.parent = nodes.has(parentPath) ? parentPath : "/";
  }

  const list = [...nodes.values()];
  const pages = list.filter((n) => n.status === "captured" || n.status === "imported");
  const orphans = pages.filter((n) => n.path !== "/" && n.inbound === 0).map((n) => n.path);
  const deep = pages.filter((n) => (n.depth ?? 0) > 3).map((n) => n.path);
  const homePage = site.pages.find((p) => p.path === "/");
  const anchors = (homePage?.extract?.anchors ?? []).filter((a) => a.linked).map((a) => ({ id: a.id, y: a.y, label: anchorLabels.get(a.id) }));
  // one-page site: a single content page whose menu points to sections (legal pages don't count)
  const onePage = pages.filter((n) => !n.legal).length <= 1 && anchors.length >= 2;

  return {
    origin: site.origin,
    onePage,
    stats: {
      pages: pages.length,
      captured: list.filter((n) => n.status === "captured").length,
      links: edges.length,
      maxDepth: Math.max(0, ...list.map((n) => n.depth ?? 0)),
      orphans: orphans.length,
      deep: deep.length,
      redirects: site.redirects?.length ?? 0,
      externalDomains: external.size,
    },
    nodes: list,
    edges,
    tree,
    menu: site.menu ?? [],
    orphans,
    deep,
    redirects: site.redirects ?? [],
    external: [...external].map(([h, links]) => ({ host: h, links })).sort((a, b) => b.links - a.links),
    anchors,
  };
}

/** Compact structure for the analyzer agent: the most important pages first. */
export function structureForAI(g: SiteGraph, limit = 40) {
  const important = [...g.nodes]
    .filter((n) => n.status === "captured" || n.status === "imported")
    .sort((a, b) => Number(b.inNav) - Number(a.inNav) || b.inbound - a.inbound || (a.depth ?? 99) - (b.depth ?? 99))
    .slice(0, limit)
    .map((n) => ({
      path: n.path,
      title: n.title,
      kind: n.kind,
      depth: n.depth,
      linkedFrom: n.inbound,
      nav: n.inNav || undefined,
      footer: n.inFooter || undefined,
    }));
  const menu = (items: MenuItem[], d = 0): unknown[] =>
    items.slice(0, 15).map((m) => ({ label: m.label, href: m.href, ...(m.children.length && d < 1 ? { sub: menu(m.children, d + 1) } : {}) }));
  return { onePage: g.onePage, pages: important, menu: menu(g.menu), stats: g.stats };
}

/** The links of one page, for the page designer agent: they must survive the redesign. */
export function pageLinksForAI(g: SiteGraph, path: string, limit = 30): string {
  const from = slash(path);
  const out = g.edges.filter((e) => e.from === from && (e.area === "content" || e.area === "aside")).slice(0, limit);
  const node = g.nodes.find((n) => n.path === from);
  const lines = out.map((e) => `- "${e.text || "(no text)"}" → ${e.to}`);
  const head = node
    ? `This page is ${node.depth === null ? "not linked from other pages" : `${node.depth} click(s) from the homepage`}, linked from ${node.inbound} page(s)${node.inNav ? ", in the main menu" : ""}.`
    : "";
  return [head, out.length ? `Links in this page's content (keep every one):\n${lines.join("\n")}` : ""].filter(Boolean).join("\n");
}

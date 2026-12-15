import site from "../data/site.json";

export type Section = { type: string; [k: string]: any };
export interface PageData {
  id: string;
  path: string;
  kind: "home" | "page" | "post" | "archive" | "contact";
  title: string;
  description?: string;
  image?: string | null;
  date?: string;
  modified?: string;
  author?: string;
  categories?: string[];
  tags?: string[];
  excerpt?: string;
  html?: string;
  sections?: Section[];
  noindex?: boolean;
  faq?: { q: string; a: string }[];
  pageCss?: string;
}

const modules = import.meta.glob<{ default: PageData }>("../data/pages/*.json", { eager: true });
export const pages: PageData[] = Object.values(modules).map((m) => m.default);

export function normalizePath(p: string): string {
  if (!p || p === "/") return "/";
  return "/" + p.replace(/^\/+|\/+$/g, "") + "/";
}

export function posts(limit?: number, category?: string): PageData[] {
  const list = pages
    .filter((p) => p.kind === "post")
    .filter((p) => !category || (p.categories || []).includes(category))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  return limit ? list.slice(0, limit) : list;
}

/** Absolute URL including the deployment sub-folder (BASE_PATH), for canonical links, sitemap and structured data. */
export function absoluteUrl(path: string): string {
  const origin = (site.url || "").replace(/\/+$/, "");
  const base = (import.meta.env.BASE_URL || "/").replace(/\/+$/, "");
  return origin + base + normalizePath(path);
}

export function formatDate(iso?: string): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString(site.lang || "en", { year: "numeric", month: "long", day: "numeric" });
  } catch { return iso.slice(0, 10); }
}

export { site };

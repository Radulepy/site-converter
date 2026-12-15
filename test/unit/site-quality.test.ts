import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { detectTrackers, formatBytes } from "../../src/capture/weight.js";
import { Project } from "../../src/core/project.js";
import { auditSite } from "../../src/generate/audit.js";
import { buildSiteJson, writeRedirects } from "../../src/generate/compose.js";
import { cleanHtml, embedPlaceholder, makeRewriter } from "../../src/generate/content.js";
import { contrastRatio, ensureContrast, themeFromTokens } from "../../src/generate/theme.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "sc-q-"));

describe("contrast", () => {
  it("fixes unreadable text colours and keeps brand colours", () => {
    const c = {
      bg: "#ffffff",
      text: "#bbbbbb",
      muted: "#cccccc",
      primary: "#ffd400",
      primaryText: "#ffffff",
      headerBg: "#000000",
      headerText: "#222222",
      footerBg: "#ffffff",
      footerText: "#111111",
    };
    const changed = ensureContrast(c);
    expect(changed).toEqual(expect.arrayContaining(["text", "muted", "primaryText", "headerText"]));
    expect(changed).not.toContain("footerText");
    expect(contrastRatio(c.text, c.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.primaryText, c.primary)).toBeGreaterThanOrEqual(4.5);
    expect(c.primary).toBe("#ffd400");
    expect(c.bg).toBe("#ffffff");
  });
});

describe("trackers and sizes", () => {
  it("detects analytics with their ids", () => {
    const t = detectTrackers([
      "https://www.googletagmanager.com/gtag/js?id=G-ABC123",
      "https://connect.facebook.net/en_US/fbevents.js",
      "https://plausible.io/js/script.js",
      "https://example.com/style.css",
    ]);
    expect(t).toEqual(
      expect.arrayContaining([
        { name: "Google Tag Manager", id: "G-ABC123" },
        { name: "Meta Pixel", id: undefined },
        { name: "Plausible", id: undefined },
      ]),
    );
    expect(formatBytes(2_500_000)).toBe("2.4 MB");
    expect(formatBytes(71_000)).toBe("69 KB");
  });
});

describe("embeds (GDPR)", () => {
  const rw = makeRewriter({ origin: "https://example.com", media: {} });
  it("turns iframes into click-to-load placeholders, YouTube without cookies", () => {
    const out = cleanHtml('<iframe src="https://www.youtube.com/embed/xyz"></iframe>', rw);
    expect(out).not.toContain("<iframe");
    expect(out).toContain('data-src="https://www.youtube-nocookie.com/embed/xyz"');
    expect(out).toContain('data-kind="video"');
    expect(cleanHtml(out, rw)).toBe(out); // stable through chat edits
  });
  it("drops placeholders with unsafe sources", () => {
    expect(cleanHtml('<div class="sc-embed" data-src="javascript:alert(1)"></div>', rw)).toBe("");
    expect(embedPlaceholder("https://www.google.com/maps/embed?x=1")).toContain("sc-embed-map");
  });
});

const fakeSite = (over: Record<string, unknown> = {}): any => ({
  url: "https://example.com/",
  origin: "https://example.com",
  capturedAt: "",
  platform: { name: "WordPress", evidence: [], wpRest: true },
  name: "Example",
  description: "",
  lang: "de",
  nav: [{ label: "Home", href: "/" }],
  footer: {
    text: "",
    links: [
      { label: "Impressum", href: "https://example.com/impressum/" },
      { label: "Datenschutz", href: "/datenschutz/" },
    ],
  },
  pages: [
    { id: "home", path: "/", kind: "home", title: "Home", description: "" },
    { id: "impressum", path: "/impressum/", kind: "page", title: "Impressum", description: "" },
  ],
  skipped: [],
  warnings: [],
  media: { "https://example.com/wp-content/uploads/2024/01/a.jpg": "/media/1-a.jpg", "https://cdn.other.com/b.jpg": "/media/2-b.jpg" },
  ...over,
});

describe("site.json", () => {
  it("keeps legal pages in the footer even when the AI drops them", () => {
    const j = buildSiteJson(fakeSite(), themeFromTokens(), {
      siteName: "Example",
      description: "",
      nav: [],
      footer: { links: [] },
      theme: { colors: {} },
    } as any);
    expect(j.footer.links).toEqual([{ label: "Impressum", href: "/impressum/" }]); // Datenschutz was not migrated: no dead link
    expect(j.privacy.consentEmbeds).toBe(true);
    expect(j.analytics.provider).toBe("");
  });
  it("carries over cookieless analytics", () => {
    const j = buildSiteJson(fakeSite({ analytics: { provider: "plausible", id: "example.com" } }), themeFromTokens(), null);
    expect(j.analytics).toEqual({ provider: "plausible", id: "example.com" });
  });
});

describe("redirects", () => {
  it("maps old same-site image URLs and the feed", () => {
    const dir = tmp();
    const n = writeRedirects(new Project(dir), fakeSite());
    expect(n).toBe(3);
    const r = fs.readFileSync(path.join(dir, "public", "_redirects"), "utf8");
    expect(r).toContain("/wp-content/uploads/2024/01/a.jpg /media/1-a.jpg 301");
    expect(r).toContain("/feed/ /rss.xml 301");
    expect(r).not.toContain("cdn.other.com");
    const v = JSON.parse(fs.readFileSync(path.join(dir, "public", "vercel.json"), "utf8"));
    expect(v.redirects[0]).toMatchObject({ permanent: true });
  });
});

describe("audit", () => {
  it("finds SEO problems and broken internal links", () => {
    const dir = tmp();
    const dist = path.join(dir, "dist");
    fs.mkdirSync(path.join(dist, "about"), { recursive: true });
    fs.writeFileSync(
      path.join(dist, "index.html"),
      '<html lang="de"><head><title>Home</title><meta name="description" content="Hello"></head><body><h1>Hi</h1><a href="/about/">ok</a><a href="/missing/">x</a><img src="/a.jpg"></body></html>',
    );
    fs.writeFileSync(path.join(dist, "about", "index.html"), "<html><head></head><body><h1>A</h1><h1>B</h1></body></html>");
    const a = auditSite(new Project(dir));
    expect(a.pages).toBe(2);
    expect(a.brokenLinks).toEqual([{ href: "/missing/", from: ["/"] }]);
    const msgs = a.issues.map((i) => `${i.page} ${i.message}`).join("\n");
    expect(msgs).toMatch(/\/ 1 image without alt text/);
    expect(msgs).toMatch(/\/about\/ Missing page language/);
    expect(msgs).toMatch(/\/about\/ 2 main headings/);
    expect(msgs).toMatch(/\/about\/ Missing page title/);
  });
});

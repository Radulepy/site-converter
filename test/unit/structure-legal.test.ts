import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildSiteGraph, pageLinksForAI, structureForAI } from "../../src/capture/graph.js";
import { collectLegal, htmlToText, isLegalLine, legalTypeOf, privacyNotes } from "../../src/capture/legal.js";
import { Project } from "../../src/core/project.js";
import { auditSite } from "../../src/generate/audit.js";
import { verifyLegal } from "../../src/generate/checks.js";
import { assignAnchors, buildSiteJson } from "../../src/generate/compose.js";
import { themeFromTokens } from "../../src/generate/theme.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "sc-s-"));
const O = "https://example.com";
const page = (p: string, title: string, links: [string, string, string][] = [], extra: Record<string, unknown> = {}): any => ({
  id: p === "/" ? "home" : p.replace(/\//g, ""),
  url: O + p,
  path: p,
  kind: p === "/" ? "home" : "page",
  title,
  description: "",
  extract: { links: links.map(([href, text, area]) => ({ href: href.startsWith("/") ? O + href : href, text, area })), blocks: [], anchors: [] },
  ...extra,
});
const site = (pages: any[], over: Record<string, unknown> = {}): any => ({
  url: `${O}/`,
  origin: O,
  capturedAt: "2026-12-16",
  platform: { name: "WordPress", evidence: [], wpRest: true },
  name: "Example",
  description: "",
  lang: "de",
  nav: [],
  footer: { text: "", links: [] },
  pages,
  skipped: [],
  warnings: [],
  media: {},
  ...over,
});

describe("knowledge tree", () => {
  const s = site([
    page("/", "Home", [
      ["/about/", "About", "nav"],
      ["/services/", "Services", "nav"],
      ["/impressum/", "Impressum", "footer"],
      ["/#contact", "Contact", "nav"],
    ]),
    page("/about/", "About", [
      ["/services/web/", "Web", "content"],
      ["/impressum/", "Impressum", "footer"],
    ]),
    page("/services/", "Services", [["/impressum/", "Impressum", "footer"]]),
    page("/services/web/", "Web", [["/services/web/details/", "Details", "content"]]),
    page("/services/web/details/", "Details", [["https://other.com/x", "Other", "content"]]),
    page("/impressum/", "Impressum"),
    page("/old-landing/", "Old landing"),
  ]);
  const g = buildSiteGraph(s);
  it("computes click depth, inbound links, menu and footer membership", () => {
    const n = (p: string) => g.nodes.find((x) => x.path === p)!;
    expect(n("/").depth).toBe(0);
    expect(n("/about/").depth).toBe(1);
    expect(n("/services/web/").depth).toBe(2);
    expect(n("/services/web/details/").depth).toBe(3);
    expect(n("/impressum/").inbound).toBe(3);
    expect(n("/impressum/").inFooter).toBe(true);
    expect(n("/impressum/").legal).toBe(true);
    expect(n("/about/").inNav).toBe(true);
    expect(n("/old-landing/").depth).toBeNull();
  });
  it("an API error never turns a captured page into a failed one", () => {
    const g2 = buildSiteGraph({ ...s, skipped: [{ url: `${O}/?rest_route=/wp/v2/categories`, reason: "categories: could not read (HTTP error)" }] });
    expect(g2.nodes.find((n) => n.path === "/")!.status).toBe("captured");
    expect(g2.stats.pages).toBe(g.stats.pages);
  });
  it("finds orphans, external domains and builds the URL tree", () => {
    expect(g.orphans).toEqual(["/old-landing/"]);
    expect(g.external).toEqual([{ host: "other.com", links: 1 }]);
    const services = g.tree.children.find((c) => c.segment === "services")!;
    expect(services.children[0].segment).toBe("web");
    expect(services.children[0].children[0].segment).toBe("details");
    expect(g.stats.maxDepth).toBe(3);
  });
  it("gives the AI the important pages and each page's links", () => {
    const st = structureForAI(g);
    expect(st.pages[0].nav).toBe(true); // menu pages first, then the most linked
    expect(st.pages.map((p) => p.path)).toContain("/impressum/");
    expect(pageLinksForAI(g, "/about/")).toContain('"Web" → /services/web/');
  });
});

describe("one-page sites", () => {
  it("is detected, and anchors go to the right sections", () => {
    const home = page(
      "/",
      "Home",
      [
        ["/#about", "About", "nav"],
        ["/#prices", "Prices", "nav"],
        ["/terms/", "Terms", "footer"],
      ],
      {
        extract: {
          links: [
            { href: `${O}/#about`, text: "About", area: "nav" },
            { href: `${O}/#prices`, text: "Prices", area: "nav" },
            { href: `${O}/terms/`, text: "Terms", area: "footer" },
          ],
          anchors: [
            { id: "about", y: 600, linked: true },
            { id: "prices", y: 1400, linked: true },
          ],
          blocks: [
            { id: "p0.b1", tag: "heading", text: "Hi", rect: { x: 0, y: 100, w: 10, h: 10 } },
            { id: "p0.b2", tag: "heading", text: "About", rect: { x: 0, y: 640, w: 10, h: 10 } },
            { id: "p0.b3", tag: "heading", text: "Prices", rect: { x: 0, y: 1450, w: 10, h: 10 } },
          ],
        },
      },
    );
    const g = buildSiteGraph(site([home, page("/terms/", "Terms")]));
    expect(g.onePage).toBe(true);
    expect(g.anchors.map((a) => a.label)).toEqual(["About", "Prices"]);
    const blocks = new Map(home.extract.blocks.map((b: any) => [b.id, b]));
    const spec = assignAnchors(
      {
        sections: [
          { type: "hero", heading: "{{p0.b1}}" },
          { type: "richtext", html: "{{p0.b2}}" },
          { type: "richtext", html: "{{p0.b3}}" },
        ],
      } as any,
      home,
      blocks as any,
      new Set(["about", "prices"]),
    );
    expect(spec.sections.map((x: any) => x.anchor)).toEqual([undefined, "about", "prices"]);
    // one long text section: anchors are placed before the right blocks inside it
    const one = assignAnchors(
      {
        sections: [
          { type: "hero", heading: "{{p0.b1}}" },
          { type: "richtext", html: "{{p0.b1}}{{p0.b2}}{{p0.b3}}" },
        ],
      } as any,
      home,
      blocks as any,
      new Set(["about", "prices"]),
    );
    expect((one.sections[1] as any).html).toBe('{{p0.b1}}<span id="about"></span>{{p0.b2}}<span id="prices"></span>{{p0.b3}}');
  });
});

describe("legal texts", () => {
  it("recognises legal pages in several languages", () => {
    expect(legalTypeOf("/impressum/")).toBe("imprint");
    expect(legalTypeOf("/politica-de-confidentialitate/")).toBe("privacy");
    expect(legalTypeOf("/x/", "Termeni și condiții")).toBe("terms");
    expect(legalTypeOf("/datenschutzerklaerung/")).toBe("privacy");
    expect(legalTypeOf("/cookie-policy/")).toBe("cookies");
    expect(legalTypeOf("/widerrufsbelehrung/")).toBe("withdrawal");
    expect(legalTypeOf("/despre/", "Despre mine")).toBeNull();
  });
  it("keeps company and copyright lines, not ordinary footer text", () => {
    expect(isLegalLine("© 2026 Psiholog Test Praxis SRL. Toate drepturile rezervate.")).toBe(true);
    expect(isLegalLine("CUI: RO12345678 · Nr. Reg. Com.: J08/1234/2020")).toBe(true);
    expect(isLegalLine("Beispiel GmbH · Amtsgericht München HRB 12345 · USt-IdNr. DE123456789")).toBe(true);
    expect(isLegalLine("Psihoterapie în limba română, în Augsburg și online.")).toBe(false);
    expect(isLegalLine("Programează-te sa vorbim")).toBe(false);
  });
  it("collects exact texts, legal badges and notes for a lawyer", () => {
    const s = site(
      [
        page("/", "Home"),
        {
          ...page("/datenschutz/", "Datenschutz"),
          contentHtml: "<p>Wir nutzen Google Analytics.</p><p>Streitschlichtung: https://ec.europa.eu/consumers/odr</p>",
        },
      ],
      {
        lang: "de",
        footer: {
          text: "",
          links: [{ label: "Datenschutz", href: `${O}/datenschutz/` }],
          lines: ["Beispiel GmbH · HRB 123", "Ein schöner Slogan"],
          badges: [{ href: "https://anpc.ro/ce-este-sal/", src: `${O}/sal.png`, alt: "ANPC SAL", w: 250, h: 50 }],
        },
      },
    );
    const r = collectLegal(s);
    expect(r.pages.map((p) => p.type)).toEqual(["privacy"]);
    expect(r.pages[0].text).toContain("Wir nutzen Google Analytics.");
    expect(r.footer.lines).toEqual(["Beispiel GmbH · HRB 123"]);
    expect(r.footer.badges).toHaveLength(1);
    expect(r.notes.join(" ")).toMatch(/ODR/);
    const notes = privacyNotes(r, { embeds: ["YouTube"], googleFontsRemoved: false });
    expect(notes.join(" ")).toMatch(/Google Analytics/);
    expect(notes.join(" ")).toMatch(/YouTube/);
  });
  it("verifies every sentence and footer line in the built site", () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, "dist", "terms"), { recursive: true });
    fs.writeFileSync(path.join(dir, "dist", "index.html"), "<html><body><footer><p>Beispiel GmbH · HRB 123</p></footer></body></html>");
    fs.writeFileSync(
      path.join(dir, "dist", "terms", "index.html"),
      "<html><body><main><p>Payment is due within seven days.</p><p>Cancellations cost the full price.</p></main></body></html>",
    );
    const record = {
      capturedAt: "",
      notes: [],
      footer: { lines: ["Beispiel GmbH · HRB 123", "© 2026 Beispiel GmbH"], badges: [], links: [] },
      pages: [
        {
          path: "/terms/",
          title: "Terms",
          type: "terms" as const,
          html: "",
          sha256: "",
          source: "page" as const,
          text: htmlToText("<p>Payment is due within seven days.</p><p>Cancellations cost the full price.</p><p>Refunds take up to fourteen days.</p>"),
        },
      ],
    };
    const v = verifyLegal(new Project(dir), record);
    expect(v.pages[0]).toMatchObject({ sentences: 3, kept: 2 });
    expect(v.pages[0].missing[0]).toMatch(/refunds/);
    expect(v.footer).toMatchObject({ lines: 2, kept: 1, missing: ["© 2026 Beispiel GmbH"] });
  });
});

describe("menu checked against the knowledge tree", () => {
  it("drops AI menu links to pages that don't exist and falls back to the original menu", () => {
    const home = page("/", "Home", [], { extract: { links: [], blocks: [], anchors: [{ id: "contact", y: 900, linked: true }] } });
    const s = site([home, page("/about/", "About")], {
      nav: [
        { label: "About", href: `${O}/about/` },
        { label: "Contact", href: `${O}/#contact` },
      ],
    });
    const ok = buildSiteJson(s, themeFromTokens(), {
      nav: [
        { label: "About", href: "/about/" },
        { label: "Blog", href: "/blog/" },
        { label: "Contact", href: "/#contact" },
      ],
    } as any);
    expect(ok.nav.map((n) => n.href)).toEqual(["/about/", "/#contact"]);
    const bad = buildSiteJson(s, themeFromTokens(), {
      nav: [
        { label: "Blog", href: "/blog/" },
        { label: "Shop", href: "/#shop" },
      ],
    } as any);
    expect(bad.nav.map((n) => n.href)).toEqual(["/about/", "/#contact"]); // original menu
  });
});

describe("anchor audit", () => {
  it("flags #links that land nowhere", () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, "dist", "about"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "dist", "index.html"),
      '<html lang="en"><head><title>Home</title><meta name="description" content="x"></head><body><h1>Hi</h1><section id="prices"></section><a href="#prices">ok</a><a href="#nowhere">x</a></body></html>',
    );
    fs.writeFileSync(
      path.join(dir, "dist", "about", "index.html"),
      '<html lang="en"><head><title>About</title><meta name="description" content="x"></head><body><h1>A</h1><a href="/#prices">ok</a><a href="/#gone">x</a></body></html>',
    );
    const a = auditSite(new Project(dir));
    expect(a.brokenAnchors.map((b) => b.href).sort()).toEqual(["#nowhere", "/#gone"]);
  });
});

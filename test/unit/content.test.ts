import { describe, expect, it } from "vitest";
import type { Block, CapturedSite } from "../../src/capture/types.js";
import { cleanHtml, makeRewriter, resolveRefs } from "../../src/generate/content.js";

const site = {
  origin: "https://example.com",
  media: { "https://example.com/wp-content/uploads/a.jpg": "/media/1-a.jpg" },
} as unknown as CapturedSite;
const rw = makeRewriter(site);

describe("makeRewriter", () => {
  it("makes internal links relative and keeps external ones", () => {
    expect(rw.link("https://www.example.com/contact/")).toBe("/contact/");
    expect(rw.link("https://other.org/x")).toBe("https://other.org/x");
  });
  it("maps downloaded media", () => {
    expect(rw.media("https://example.com/wp-content/uploads/a.jpg")).toBe("/media/1-a.jpg");
  });
});

describe("cleanHtml", () => {
  it("removes scripts, styles and unknown attributes", () => {
    const out = cleanHtml('<p style="color:red" onclick="x()">Hi<script>alert(1)</script></p><style>p{}</style>', rw);
    expect(out).toBe("<p>Hi</p>");
  });
  it("keeps WordPress block classes, including ones with underscores", () => {
    const out = cleanHtml(
      '<div class="wp-block-media-text foo"><figure class="wp-block-media-text__media"><img src="https://example.com/wp-content/uploads/a.jpg"></figure></div>',
      rw,
    );
    expect(out).toContain('class="wp-block-media-text"');
    expect(out).toContain('class="wp-block-media-text__media"');
    expect(out).toContain('src="/media/1-a.jpg"');
  });
  it("turns WordPress YouTube embeds into privacy-friendly iframes", () => {
    const out = cleanHtml('<figure class="wp-block-embed"><div class="wp-block-embed__wrapper">https://www.youtube.com/watch?v=abcdefghijk</div></figure>', rw);
    expect(out).toContain("youtube-nocookie.com/embed/abcdefghijk");
  });
  it("drops iframes from unknown hosts", () => {
    expect(cleanHtml('<iframe src="https://evil.example/x"></iframe>', rw)).toBe("");
  });
});

describe("resolveRefs", () => {
  const blocks = new Map<string, Block>([
    ["p0.b1", { id: "p0.b1", section: 0, tag: "heading", level: 1, text: "Hello", rect: { x: 0, y: 0, w: 1, h: 1 } }],
    [
      "p0.b2",
      { id: "p0.b2", section: 0, tag: "text", text: "World", html: 'World <a href="https://example.com/about/">us</a>', rect: { x: 0, y: 0, w: 1, h: 1 } },
    ],
    ["p0.b3", { id: "p0.b3", section: 0, tag: "image", src: "https://example.com/wp-content/uploads/a.jpg", alt: "A", rect: { x: 0, y: 0, w: 1, h: 1 } }],
    ["p0.b4", { id: "p0.b4", section: 0, tag: "button", text: "Book", href: "https://example.com/contact/", rect: { x: 0, y: 0, w: 1, h: 1 } }],
  ]);
  it("inserts exact content for references", () => {
    const problems: string[] = [];
    const out = resolveRefs(
      { sections: [{ type: "hero", heading: "{{p0.b1}}", text: "{{p0.b2}}", image: "{{p0.b3}}", buttons: [{ label: "{{p0.b4}}", href: "{{p0.b4}}" }] }] },
      blocks,
      rw,
      problems,
    );
    const hero = out.sections[0] as any;
    expect(hero.heading).toBe("Hello");
    expect(hero.text).toContain('href="/about/"');
    expect(hero.image).toBe("/media/1-a.jpg");
    expect(hero.buttons[0]).toEqual({ label: "Book", href: "/contact/" });
    expect(problems).toEqual([]);
  });
  it("wraps text blocks in paragraphs inside html fields", () => {
    const out = resolveRefs({ html: "{{p0.b1}}{{p0.b2}}" }, blocks, rw, []);
    expect(out.html).toMatch(/^<h2>Hello<\/h2><p>World/);
  });
  it("reports unknown references", () => {
    const problems: string[] = [];
    resolveRefs({ heading: "{{p9.b9}}" }, blocks, rw, problems);
    expect(problems[0]).toContain("p9.b9");
  });
});

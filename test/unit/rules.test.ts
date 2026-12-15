import { describe, expect, it } from "vitest";
import type { Block, CapturedPage } from "../../src/capture/types.js";
import { rulesSpec } from "../../src/generate/rules.js";

const b = (id: number, tag: Block["tag"], rect: [number, number, number, number], extra: Partial<Block> = {}): Block =>
  ({ id: `p0.b${id}`, section: 0, tag, rect: { x: rect[0], y: rect[1], w: rect[2], h: rect[3] }, ...extra }) as Block;
const page = (blocks: Block[]) => ({ id: "home", path: "/", kind: "home", title: "T", description: "", extract: { blocks } }) as unknown as CapturedPage;

describe("rulesSpec", () => {
  it("turns text on top of a big image into a cover hero", () => {
    const spec = rulesSpec(
      page([
        b(1, "image", [300, 100, 700, 400], { src: "x.jpg" }),
        b(2, "heading", [340, 180, 600, 60], { level: 2, text: "Welcome" }),
        b(3, "text", [340, 260, 600, 40], { text: "Intro" }),
        b(4, "button", [340, 320, 200, 44], { text: "Book", href: "/contact/" }),
      ]),
    );
    const hero = spec.sections[0] as any;
    expect(hero.type).toBe("hero");
    expect(hero.variant).toBe("cover");
    expect(hero.heading).toBe("{{p0.b2}}");
    expect(hero.boxed).toBe(true);
    expect(hero.buttons).toHaveLength(1);
  });
  it("builds a contact section from a form", () => {
    const spec = rulesSpec(
      page([
        b(1, "heading", [0, 0, 500, 40], { level: 2, text: "Contact" }),
        b(2, "form", [0, 60, 500, 300], { fields: [{ name: "email", label: "Email", type: "email", required: true }] }),
      ]),
    );
    expect(spec.sections[0]).toMatchObject({ type: "contact", form: "{{p0.b2}}" });
  });
  it("makes features from several small headings with text", () => {
    const spec = rulesSpec(
      page([
        b(1, "heading", [0, 0, 200, 30], { level: 3, text: "A" }),
        b(2, "text", [0, 40, 200, 30], { text: "a" }),
        b(3, "heading", [300, 0, 200, 30], { level: 3, text: "B" }),
        b(4, "text", [300, 40, 200, 30], { text: "b" }),
        b(5, "heading", [600, 0, 200, 30], { level: 3, text: "C" }),
        b(6, "text", [600, 40, 200, 30], { text: "c" }),
      ]),
    );
    expect(spec.sections[0]).toMatchObject({ type: "features", columns: 3 });
  });
  it("never returns an empty page", () => {
    expect(rulesSpec(page([])).sections.length).toBeGreaterThan(0);
  });
});

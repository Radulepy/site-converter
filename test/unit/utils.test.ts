import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { estimateImageTokens, extractJson } from "../../src/ai/client.js";
import { isCrawlable, pageId, urlPath } from "../../src/capture/net.js";
import { downscalePng, similarity } from "../../src/core/image.js";
import { scopeCss } from "../../src/generate/compose.js";

const png = (w: number, h: number, rgb: [number, number, number]) => {
  const p = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) p.data.set([...rgb, 255], i * 4);
  return PNG.sync.write(p);
};

describe("net helpers", () => {
  it("normalises paths with a trailing slash", () => {
    expect(urlPath("https://a.com/about")).toBe("/about/");
    expect(urlPath("https://a.com/file.pdf")).toBe("/file.pdf");
  });
  it("only crawls public pages of the same site", () => {
    expect(isCrawlable("https://www.a.com/x/", "https://a.com")).toBe(true);
    expect(isCrawlable("https://b.com/x/", "https://a.com")).toBe(false);
    expect(isCrawlable("https://a.com/wp-admin/", "https://a.com")).toBe(false);
    expect(isCrawlable("https://a.com/tag/news/", "https://a.com")).toBe(false);
  });
  it("creates file-safe page ids", () => {
    expect(pageId("/")).toBe("home");
    expect(pageId("/servicii/terapie/")).toBe("servicii__terapie");
  });
});

describe("AI helpers", () => {
  it("extracts JSON from fenced or plain answers", () => {
    expect(extractJson('Sure!\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('text {"b":[1,2]} more')).toEqual({ b: [1, 2] });
    expect(extractJson("no json here")).toBeUndefined();
  });
  it("estimates image tokens like the Claude formula", () => {
    expect(estimateImageTokens(1000, 1000)).toBe(1296);
  });
});

describe("images", () => {
  it("scores identical images 100 and different images lower", () => {
    const a = png(40, 80, [255, 255, 255]);
    expect(similarity(a, a).score).toBe(100);
    expect(similarity(a, png(40, 80, [0, 0, 0])).score).toBeLessThan(40);
    expect(similarity(a, png(40, 160, [255, 255, 255])).heightRatio).toBe(0.5);
  });
  it("downscales to the requested width", () => {
    expect(PNG.sync.read(downscalePng(png(200, 100, [1, 2, 3]), 50)).width).toBe(50);
  });
});

describe("scopeCss", () => {
  it("prefixes selectors with the page class", () => {
    expect(scopeCss(".hero{color:red} body{margin:0}", "home")).toBe(".page-home .hero{color:red}body.page-home{margin:0}");
  });
  it("ignores empty css", () => {
    expect(scopeCss("  ", "x")).toBeUndefined();
  });
});

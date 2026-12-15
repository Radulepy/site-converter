import { describe, expect, it } from "vitest";
import { fontStack, luminance, primaryFamily, themeFromTokens, toHex } from "../../src/generate/theme.js";

describe("toHex", () => {
  it("converts rgb and rgba", () => {
    expect(toHex("rgb(255, 0, 16)")).toBe("#ff0010");
    expect(toHex("rgba(17, 17, 17, 1)")).toBe("#111111");
  });
  it("treats transparent as undefined", () => {
    expect(toHex("rgba(0, 0, 0, 0)")).toBeUndefined();
  });
  it("passes hex through (lowercased)", () => {
    expect(toHex("#ABCDEF")).toBe("#abcdef");
  });
});

describe("fonts", () => {
  it("extracts the first non-generic family", () => {
    expect(primaryFamily('"Manrope", sans-serif')).toBe("Manrope");
    expect(primaryFamily("sans-serif")).toBeUndefined();
  });
  it("adds fallbacks", () => {
    expect(fontStack("Manrope, sans-serif")).toMatch(/^'Manrope', system-ui/);
  });
});

describe("themeFromTokens", () => {
  const base = {
    bodyFont: "Inter, sans-serif",
    headingFont: "Inter, sans-serif",
    textColor: "rgb(17,17,17)",
    bgColor: "rgb(255,255,255)",
    headingColor: "rgb(17,17,17)",
    headingWeight: "600",
    linkColor: "rgb(30,58,95)",
    buttonBg: "rgb(180,83,9)",
    buttonText: "rgb(255,255,255)",
    buttonRadius: "9999px",
    headerBg: "rgb(255,255,255)",
    headerText: "rgb(17,17,17)",
    footerBg: "rgb(28,25,23)",
    footerText: "rgb(245,245,244)",
    baseSize: "18px",
    contentWidth: 640,
    fontFaces: [],
  };
  it("uses the button colour as primary and keeps pill buttons", () => {
    const t = themeFromTokens(base);
    expect(t.colors.primary).toBe("#b45309");
    expect(t.buttonRadius).toBe("9999px");
  });
  it("derives a narrow max width from the measured content column", () => {
    expect(themeFromTokens(base).maxWidth).toBe("736px");
  });
  it("works without tokens", () => {
    expect(themeFromTokens(undefined).colors.bg).toBe("#ffffff");
  });
  it("computes luminance", () => {
    expect(luminance("#ffffff")).toBeCloseTo(1);
    expect(luminance("#000000")).toBeCloseTo(0);
  });
});

import { describe, expect, it } from "vitest";
import { cleanSecret, looksLikeSecret } from "../../src/cli/ui/secret.js";

describe("pasting a key", () => {
  it("cleans what people copy from web pages and emails", () => {
    expect(cleanSecret("  sk-ant-api03-abcdefghijklmnop\r\n")).toBe("sk-ant-api03-abcdefghijklmnop");
    expect(cleanSecret('\uFEFF"sk-proj-1234567890abcdef"')).toBe("sk-proj-1234567890abcdef");
    expect(cleanSecret("\n\n  AIzaSyA1234567890abcdefg  \nsecond line")).toBe("AIzaSyA1234567890abcdefg");
    expect(cleanSecret("")).toBe("");
  });
  it("recognises a key and rejects other clipboard text", () => {
    expect(looksLikeSecret("sk-ant-api03-abcdefghijklmnop")).toBe(true);
    expect(looksLikeSecret("https://example.com/some page")).toBe(false);
    expect(looksLikeSecret("short")).toBe(false);
    expect(looksLikeSecret("x".repeat(600))).toBe(false);
  });
});

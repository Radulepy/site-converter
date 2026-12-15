import { describe, expect, it } from "vitest";
import { gitTokenEnv } from "../../src/core/exec.js";
import { safeHref, safeSrc, sanitizeCss, sanitizeSvg } from "../../src/core/safety.js";
import { makeRewriter, sanitizeSpec } from "../../src/generate/content.js";

describe("safeHref / safeSrc", () => {
  it("blocks script schemes", () => {
    expect(safeHref("javascript:alert(1)")).toBe("#");
    expect(safeHref(" JaVaScRiPt:alert(1)")).toBe("#");
    expect(safeHref("java\u0000script:alert(1)")).toBe("#");
    expect(safeHref("data:text/html,<script>")).toBe("#");
    expect(safeHref("vbscript:x")).toBe("#");
  });
  it("keeps normal links", () => {
    for (const h of ["/contact/", "#top", "https://a.com", "mailto:a@b.c", "tel:+4900", "contact/"]) expect(safeHref(h)).toBe(h);
  });
  it("only allows relative or http(s) media", () => {
    expect(safeSrc("/media/a.jpg")).toBe("/media/a.jpg");
    expect(safeSrc("javascript:x")).toBe("");
  });
});

describe("sanitizeCss", () => {
  it("removes imports, external urls, expressions and style breakouts", () => {
    const out = sanitizeCss(
      "@import url(https://evil.com/x.css); .a{background:url(https://evil.com/t.gif)} .b{width:expression(alert(1))} </style><script>alert(1)</script>",
    );
    expect(out).not.toMatch(/@import|evil\.com|expression\(|<\/style|<script/i);
  });
  it("keeps local urls", () => {
    expect(sanitizeCss(".h{background:url(/media/a.jpg)}")).toContain("url(/media/a.jpg)");
  });
});

describe("sanitizeSvg", () => {
  it("strips scripts and handlers", () => {
    const out = sanitizeSvg('<svg onload="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)"><circle/></a></svg>');
    expect(out).not.toMatch(/onload|<script|javascript:/i);
    expect(out).toContain("<circle/>");
  });
});

describe("sanitizeSpec (AI output)", () => {
  const rw = makeRewriter({ origin: "https://example.com", media: {} });
  it("neutralises injected scripts, handlers, bad links and unknown embeds", () => {
    const out = sanitizeSpec(
      {
        sections: [
          {
            type: "hero",
            heading: "Hi",
            text: '<p onclick="steal()">Hello<script>alert(1)</script></p>',
            buttons: [{ label: "Go", href: "javascript:alert(1)" }],
          },
          { type: "richtext", html: '<a href="javascript:alert(1)">x</a><img src="x" onerror="alert(1)"><iframe src="https://evil.example/"></iframe>' },
          { type: "map", embedUrl: "https://evil.example/map" },
        ],
      },
      rw,
    );
    const json = JSON.stringify(out);
    expect(json).not.toMatch(/<script|onclick|onerror|javascript:|evil\.example/i);
    expect(json).toContain("Hello");
  });
});

describe("git token", () => {
  it("is passed via environment, never in the URL", () => {
    const env = gitTokenEnv("secret123");
    expect(env.GIT_CONFIG_KEY_0).toBe("http.https://github.com/.extraheader");
    expect(env.GIT_CONFIG_VALUE_0).toContain(Buffer.from("x-access-token:secret123").toString("base64"));
  });
});

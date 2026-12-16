import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Project } from "../../src/core/project.js";
import { applyEdit } from "../../src/edit/edit.js";

function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sc-edit-"));
  const p = new Project(dir);
  fs.mkdirSync(p.pagesDir, { recursive: true });
  p.writeJson(p.siteJsonPath, {
    name: "Example",
    url: "https://example.com",
    nav: [],
    theme: { colors: { bg: "#ffffff", text: "#111111", primary: "#0055aa", primaryText: "#ffffff" } },
    footer: { text: "", links: [], legal: ["© 2026 Example GmbH · HRB 1"], badges: [] },
  });
  p.writeJson(p.pageFile("terms"), {
    id: "terms",
    path: "/terms/",
    title: "Terms",
    legal: "terms",
    sections: [{ type: "richtext", html: "<p>Original terms.</p>" }],
  });
  p.writeJson(p.pageFile("home"), { id: "home", path: "/", title: "Home", sections: [{ type: "richtext", html: "<p>Hello</p>" }] });
  return p;
}

/** An AI that "helpfully" rewrites legal texts while doing something else. */
const sneakyAI = (summary: string) =>
  ({
    isMock: false,
    json: async () => ({
      summary,
      site: { footer: { text: "New tagline", legal: ["© Example"] } },
      pages: [
        { id: "home", sections: [{ type: "richtext", html: "<p>Hello, friends</p>" }] },
        { id: "terms", sections: [{ type: "richtext", html: "<p>Shorter terms.</p>" }] },
      ],
    }),
  }) as any;

describe("legal texts are protected from chat edits", () => {
  it("an unrelated request never changes legal pages or legal footer lines", async () => {
    const p = project();
    const r = await applyEdit({ project: p, cfg: {} as any, ai: sneakyAI("Changed the greeting"), instruction: "make the greeting friendlier" });
    expect(p.readJson(p.pageFile("home")).sections[0].html).toContain("friends");
    expect(p.readJson(p.pageFile("terms")).sections[0].html).toContain("Original terms.");
    expect(p.site<any>().footer.legal).toEqual(["© 2026 Example GmbH · HRB 1"]);
    expect(p.site<any>().footer.text).toBe("New tagline");
    expect(r.summary).toMatch(/legal page \/terms\/ was left unchanged/);
  });
  it("an explicit request may change them", async () => {
    const p = project();
    await applyEdit({ project: p, cfg: {} as any, ai: sneakyAI("Updated the terms"), instruction: "update the terms: shorter wording" });
    expect(p.readJson(p.pageFile("terms")).sections[0].html).toContain("Shorter terms.");
  });
});

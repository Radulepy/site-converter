import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { templateDir } from "../../src/core/project.js";
import { satisfies, siteNodeRange } from "../../src/core/toolchain.js";

describe("Node version ranges", () => {
  it("understands the ranges package.json engines use", () => {
    expect(satisfies("22.17.1", ">=22.23.4")).toBe(false);
    expect(satisfies("22.23.5", ">=22.23.4")).toBe(true);
    expect(satisfies("24.1.0", ">=22.23.4")).toBe(true);
    expect(satisfies("20.19.0", "^20.19.0 || >=22.12.0")).toBe(true);
    expect(satisfies("21.0.0", "^20.19.0 || >=22.12.0")).toBe(false);
    expect(satisfies("18.20.8", ">=18.20.8 <19")).toBe(true);
    expect(satisfies("22.1.0", "22.x")).toBe(true);
    expect(satisfies("22.1.0", "~22.2")).toBe(false);
  });
  it("reads the generated sites' requirement from the template", () => {
    expect(siteNodeRange()).toBe(">=22.23.4");
  });
});

describe("template requirement stays in sync with Astro", () => {
  const astro = path.join(templateDir(), "node_modules", "astro", "package.json");
  it.skipIf(!fs.existsSync(astro))("engines.node equals Astro's", () => {
    expect(siteNodeRange()).toBe(JSON.parse(fs.readFileSync(astro, "utf8")).engines.node);
  });
});

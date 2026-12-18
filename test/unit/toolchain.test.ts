import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { templateDir } from "../../src/core/project.js";
import { nodePlan, privateNodeRange, satisfies, siteNodeRange, TOOL_NODE_RANGE } from "../../src/core/toolchain.js";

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
  it("tool requirement matches package.json engines.node and rejects Node 20", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(templateDir(), "..", "package.json"), "utf8"));
    expect(pkg.engines.node).toBe(TOOL_NODE_RANGE);
    expect(satisfies("20.18.1", TOOL_NODE_RANGE)).toBe(false);
    expect(satisfies("22.12.0", TOOL_NODE_RANGE)).toBe(true);
  });
});

describe("template requirement stays in sync with Astro", () => {
  const astro = path.join(templateDir(), "node_modules", "astro", "package.json");
  it.skipIf(!fs.existsSync(astro))("engines.node equals Astro's", () => {
    expect(siteNodeRange()).toBe(JSON.parse(fs.readFileSync(astro, "utf8")).engines.node);
  });
});

describe("Node setup for people who never installed Node", () => {
  it("runs on a new enough Node, otherwise switches to a private copy or offers a download", () => {
    expect(nodePlan("22.24.0")).toBe("run");
    expect(nodePlan("20.18.1", { node: "/x/node" })).toBe("switch");
    expect(nodePlan("20.18.1")).toBe("download");
    expect(nodePlan("18.0.0")).toBe("download");
  });
  it("downloads one copy that serves both the tool and the websites", () => {
    expect(satisfies("22.12.0", privateNodeRange())).toBe(satisfies("22.12.0", siteNodeRange()));
    expect(satisfies("22.24.0", privateNodeRange())).toBe(true);
  });
  const root = path.join(templateDir(), "..");
  it("ships double-click launchers that verify the download and ask first", () => {
    for (const f of ["Site Converter.cmd", "Site Converter.command", "start.sh", "scripts/launcher/ensure-node.ps1", "scripts/launcher/ensure-node.sh"])
      expect(fs.existsSync(path.join(root, f)), f).toBe(true);
    const ps = fs.readFileSync(path.join(root, "scripts/launcher/ensure-node.ps1"), "utf8");
    const sh = fs.readFileSync(path.join(root, "scripts/launcher/ensure-node.sh"), "utf8");
    for (const s of [ps, sh]) {
      expect(s).toMatch(/SHASUMS256\.txt/);
      expect(s).toMatch(/Download it now\? \(Y\/n\)/);
      expect(s).toMatch(/template[\\/]package\.json/);
    }
    expect(ps).toMatch(/Get-FileHash -Algorithm SHA256/);
    expect(fs.readFileSync(path.join(root, "Site Converter.cmd"), "utf8")).toContain("\r\n");
  });
});

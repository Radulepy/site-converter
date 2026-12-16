import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ensureOutputFolders, exportsDir, listProjects, outputRoot, siteFolderName, websitesDir } from "../../src/core/workspace.js";

const prev = process.env.SITE_CONVERTER_OUTPUT;
afterEach(() => {
  if (prev === undefined) delete process.env.SITE_CONVERTER_OUTPUT;
  else process.env.SITE_CONVERTER_OUTPUT = prev;
});

describe("output folder", () => {
  it("defaults to <Documents>/Site Converter, overridable by config and env", () => {
    delete process.env.SITE_CONVERTER_OUTPUT;
    expect(path.basename(outputRoot())).toBe("Site Converter");
    expect(outputRoot({ outputDir: "/data/sites" })).toBe(path.resolve("/data/sites"));
    process.env.SITE_CONVERTER_OUTPUT = "/env/out";
    expect(outputRoot({ outputDir: "/data/sites" })).toBe(path.resolve("/env/out"));
  });
  it("creates websites/ and exports/ and lists converted websites", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "sc-out-"));
    const cfg = { outputDir: root };
    ensureOutputFolders(cfg);
    expect(fs.existsSync(websitesDir(cfg)) && fs.existsSync(exportsDir(cfg)) && fs.existsSync(path.join(root, "README.txt"))).toBe(true);
    fs.mkdirSync(path.join(websitesDir(cfg), "example.com", "src", "data"), { recursive: true });
    fs.writeFileSync(path.join(websitesDir(cfg), "example.com", "src", "data", "site.json"), "{}");
    fs.mkdirSync(path.join(websitesDir(cfg), "not-a-site"));
    expect(listProjects(cfg).map((x) => x.name)).toEqual(["example.com"]);
    expect(siteFolderName("https://www.psiholog-augsburg.com/despre/")).toBe("psiholog-augsburg.com");
  });
});

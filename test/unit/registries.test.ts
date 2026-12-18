import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { listProviders, priceFor, providerInfo, registerProvider, resolveApiKey } from "../../src/ai/registry.js";
import { DEFAULT_CONFIG, loadConfig } from "../../src/core/config.js";
import { scriptedPrompter } from "../../src/core/prompter.js";
import { deployWarnings, listDeployTargets, registerDeployTarget } from "../../src/deploy/index.js";
import { allSections, BUILTIN_SECTIONS, defineSection, registerSection, SectionSchema, sectionCatalog } from "../../src/sections/index.js";
import { listSources, registerSource } from "../../src/sources/index.js";

describe("AI providers", () => {
  it("has the built-in providers", () => {
    expect(listProviders().map((p) => p.id)).toEqual(expect.arrayContaining(["anthropic", "openai", "google", "xai", "local", "mock"]));
  });
  it("resolves prices: override > known > free", () => {
    expect(priceFor(DEFAULT_CONFIG, "anthropic", "claude-sonnet-5-5")).toEqual({ input: 2, output: 10 });
    expect(priceFor({ ...DEFAULT_CONFIG, providers: { anthropic: { price: { input: 1, output: 1 } } } }, "anthropic", "claude-sonnet-5-5")).toEqual({
      input: 1,
      output: 1,
    });
    expect(priceFor(DEFAULT_CONFIG, "local", "anything")).toEqual({ input: 0, output: 0 });
    expect(priceFor(DEFAULT_CONFIG, "openai", "unknown-model")).toBeUndefined();
    expect(providerInfo("openai").defaultModel).toBe("gpt-6.2-sol");
    expect(priceFor(DEFAULT_CONFIG, "openai", "gpt-6.2-sol")).toEqual({ input: 2, output: 10 });
    expect(priceFor(DEFAULT_CONFIG, "openai", "gpt-6.3-astra")).toEqual({ input: 8, output: 40 });
  });
  it("prefers environment keys over config", () => {
    process.env.SITE_CONVERTER_ANTHROPIC_KEY = "env-key";
    expect(resolveApiKey({ ...DEFAULT_CONFIG, providers: { anthropic: { apiKey: "cfg" } } }, "anthropic")).toBe("env-key");
    delete process.env.SITE_CONVERTER_ANTHROPIC_KEY;
  });
  it("accepts plugins", () => {
    registerProvider({ id: "test-ai", label: "Test", defaultModel: "m", suggestedModels: ["m"], needsKey: false, free: true, create: () => null });
    expect(listProviders().some((p) => p.id === "test-ai")).toBe(true);
  });
});

describe("sections", () => {
  it("lists every built-in section in the AI catalog", () => {
    const cat = sectionCatalog();
    for (const s of BUILTIN_SECTIONS) expect(cat).toContain(`- ${s.type}:`);
  });
  it("has a template component for every built-in section", () => {
    const dir = path.resolve(__dirname, "../../template/src/components/sections");
    const files = fs.readdirSync(dir).map((f) => f.replace(/\.astro$/, "").toLowerCase());
    for (const s of BUILTIN_SECTIONS) expect(files).toContain(s.type.toLowerCase());
  });
  it("validates sections with detailed errors", () => {
    expect(SectionSchema.safeParse({ type: "hero", heading: "Hi" }).success).toBe(true);
    const bad = z.array(SectionSchema).safeParse([{ type: "gallery" }]);
    expect(bad.success).toBe(false);
    expect(JSON.stringify(bad.error?.issues)).toContain("images");
    expect(SectionSchema.safeParse({ type: "nope" }).success).toBe(false);
  });
  it("accepts custom section types", () => {
    registerSection(defineSection("timeline", "items[{date, text}]", { items: z.array(z.object({ date: z.string(), text: z.string() })) }));
    expect(allSections().some((s) => s.type === "timeline")).toBe(true);
    expect(SectionSchema.safeParse({ type: "timeline", items: [{ date: "2026", text: "x" }] }).success).toBe(true);
  });
});

describe("deploy targets and sources", () => {
  it("has github, vercel and zip", () => {
    expect(listDeployTargets().map((t) => t.id)).toEqual(expect.arrayContaining(["github", "vercel", "zip"]));
  });
  it("accepts plugins", async () => {
    registerDeployTarget({ id: "test", label: "Test", deploy: async () => ({ url: "https://x" }) });
    registerSource({ id: "test", label: "Test", detect: async () => false, read: async () => ({ platform: "x", items: [], skipped: [] }) });
    expect(listDeployTargets().some((t) => t.id === "test")).toBe(true);
    expect(listSources().some((s) => s.id === "test")).toBe(true);
  });
  it("warns about unconnected forms", () => {
    const w = deployWarnings([{ sections: [{ type: "contact" }] }], { forms: { endpoint: "" }, credit: true });
    expect(w.map((x) => x.level)).toEqual(["warn", "info"]);
    expect(deployWarnings([], { credit: false })).toEqual([]);
  });
});

describe("config", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sc-cfg-"));
  afterEach(() => {
    delete process.env.SITE_CONVERTER_HOME;
  });
  it("keeps valid fields and drops invalid ones", () => {
    process.env.SITE_CONVERTER_HOME = dir;
    fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify({ provider: "openai", costCapUsd: "lots", maxPages: 10 }));
    const cfg = loadConfig();
    expect(cfg.provider).toBe("openai");
    expect(cfg.maxPages).toBe(10);
    expect(cfg.costCapUsd).toBe(5);
  });
});

describe("scriptedPrompter", () => {
  it("answers from a map or defaults", async () => {
    const ui = scriptedPrompter({ "Repo?": "my-site" }, () => {});
    expect(await ui.text({ message: "Repo?" })).toBe("my-site");
    expect(await ui.confirm({ message: "Ok?", initialValue: false })).toBe(false);
    expect(await ui.select({ message: "Pick", options: [{ value: "a", label: "A" }] })).toBe("a");
  });
});

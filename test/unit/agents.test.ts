import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseFrontmatter, setFrontmatterValue } from "../../src/agents/frontmatter.js";
import { AGENT_IDS, customizeAgent, listAgentIds, loadAgent, loadAgents, resetAgent, setAgentSetting } from "../../src/agents/index.js";
import { routeFor } from "../../src/ai/registry.js";
import { ConfigSchema } from "../../src/core/config.js";

let home: string;
const prevHome = process.env.SITE_CONVERTER_HOME;
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "sc-agents-"));
  process.env.SITE_CONVERTER_HOME = home;
});
afterEach(() => {
  if (prevHome === undefined) delete process.env.SITE_CONVERTER_HOME;
  else process.env.SITE_CONVERTER_HOME = prevHome;
  fs.rmSync(home, { recursive: true, force: true });
});

describe("front-matter", () => {
  it("parses values, comments and inline comments", () => {
    const f = parseFrontmatter('---\n# note\nid: x\nmodel: claude-haiku-5-5 # cheap\nprovider:\ntemperature: 0.3\nflag: true\nname: "A: B"\n---\nBody');
    expect(f.data).toEqual({ id: "x", model: "claude-haiku-5-5", provider: undefined, temperature: 0.3, flag: true, name: "A: B" });
    expect(f.body.trim()).toBe("Body");
  });
  it("sets one value and keeps the rest", () => {
    const src = "---\n# keep me\nid: x\nmodel:\n---\nBody";
    const out = setFrontmatterValue(src, "model", "gpt-5.2");
    expect(out).toContain("# keep me");
    expect(out).toContain("model: gpt-5.2");
    expect(setFrontmatterValue(out, "maxImages", 3)).toMatch(/maxImages: 3\n---/);
  });
});

describe("agents", () => {
  it("ships the pipeline agents with prompts, includes and the security rule", () => {
    const all = loadAgents();
    for (const id of AGENT_IDS) {
      expect(all[id].source.scope).toBe("builtin");
      expect(all[id].warnings).toEqual([]);
      expect(all[id].system).toContain("SECURITY:");
      expect(all[id].system).not.toContain("{{>");
      expect(all[id].system).not.toContain("<!--");
    }
    expect(all["page-designer"].system).toContain("CONTENT RULES");
    expect(all["page-designer"].system).toContain("{{p0.b3}}"); // block-reference examples survive
    expect(all["page-designer"].system).toContain("hero"); // section catalog included
  });

  it("user override wins; missing settings come from the built-in file", () => {
    const dir = path.join(home, "agents");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "analyzer.md"), "---\nmodel: claude-haiku-5-5\n---\n");
    const a = loadAgent("analyzer");
    expect(a.source.scope).toBe("user");
    expect(a.model).toBe("claude-haiku-5-5");
    expect(a.maxOutputTokens).toBe(3000); // from built-in
    expect(a.system).toContain("senior web designer"); // empty body → built-in prompt
  });

  it("project override wins over user override", () => {
    const proj = fs.mkdtempSync(path.join(os.tmpdir(), "sc-proj-"));
    setAgentSetting("page-designer", "temperature", "0.5");
    setAgentSetting("page-designer", "temperature", "0.1", "project", proj);
    expect(loadAgent("page-designer").temperature).toBe(0.5);
    expect(loadAgent("page-designer", { projectDir: proj }).temperature).toBe(0.1);
    fs.rmSync(proj, { recursive: true, force: true });
  });

  it("bad values and typos become warnings, not crashes", () => {
    const dir = path.join(home, "agents");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "page-fixer.md"), "---\ntemperature: hot\nmodle: x\n---\nFix it. {{> nope}}");
    const a = loadAgent("page-fixer");
    expect(a.temperature).toBe(0.2);
    expect(a.warnings.join(" ")).toMatch(/temperature/);
    expect(a.warnings.join(" ")).toMatch(/unknown setting "modle"/);
    expect(a.warnings.join(" ")).toMatch(/nope/);
  });

  it("customize, set and reset", () => {
    const file = customizeAgent("site-editor");
    expect(fs.readFileSync(file, "utf8")).toContain("id: site-editor");
    expect(() => setAgentSetting("site-editor", "temperature", "9")).toThrow();
    expect(() => setAgentSetting("site-editor", "id", "x")).toThrow();
    setAgentSetting("site-editor", "maxImages", "0");
    expect(loadAgent("site-editor").maxImages).toBe(0);
    expect(resetAgent("site-editor")).toBe(true);
    expect(loadAgent("site-editor").source.scope).toBe("builtin");
  });

  it("lists extra agent files from override folders", () => {
    const dir = path.join(home, "agents");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "alt-text.md"), "---\nname: Alt text\n---\nDescribe images.");
    expect(listAgentIds()).toContain("alt-text");
  });
});

describe("routing", () => {
  const cfg = ConfigSchema.parse({ provider: "anthropic", providers: { anthropic: { apiKey: "sk-test" } } });
  it("uses the agent's model with the default provider", () => {
    expect(routeFor(cfg, { id: "a", model: "claude-haiku-5-5" })).toMatchObject({ provider: "anthropic", model: "claude-haiku-5-5" });
  });
  it("falls back to the default provider when the agent's provider has no key", () => {
    const saved = { ...process.env };
    for (const k of Object.keys(process.env)) if (/OPENAI|SITE_CONVERTER_OPENAI/.test(k)) delete process.env[k];
    const r = routeFor(cfg, { id: "a", provider: "openai", model: "gpt-5.2" });
    process.env = saved;
    expect(r.provider).toBe("anthropic");
    expect(r.model).not.toBe("gpt-5.2");
    expect(r.warnings[0]).toMatch(/no API key/);
  });
  it("local models need no key", () => {
    expect(routeFor(cfg, { id: "a", provider: "local", model: "qwen2.5vl:7b" })).toMatchObject({ provider: "local", model: "qwen2.5vl:7b", warnings: [] });
  });
});

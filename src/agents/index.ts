import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { BRAND } from "../brand.js";
import { configDir } from "../core/config.js";
import { findPackageDir } from "../core/project.js";
import { PROMPT_INJECTION_GUARD } from "../core/safety.js";
import { sectionCatalog } from "../sections/index.js";
import { type FrontValue, parseFrontmatter, setFrontmatterValue } from "./frontmatter.js";

/**
 * AI agents are plain files: `agents/<id>.md` = settings (front-matter) + system prompt (Markdown).
 *
 * Lookup order (first match wins):
 *   1. project  <project>/.site-converter/agents/<id>.md   (one website only)
 *   2. custom   $SITE_CONVERTER_AGENTS_DIR/<id>.md          (teams, CI)
 *   3. user     <config dir>/agents/<id>.md                (all your conversions)
 *   4. builtin  <install dir>/agents/<id>.md               (shipped with the tool; updated on upgrade)
 *
 * Settings missing from an override are taken from the built-in file, so an override can be one line.
 */

/** Agents the pipeline runs. Plugins may add more files; they are listed and loadable too. */
export const AGENT_IDS = ["analyzer", "page-designer", "page-fixer", "site-editor"] as const;
export type AgentId = (typeof AGENT_IDS)[number];

export const AgentSettingsSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/, "use lowercase letters, digits and dashes"),
  name: z.string().default(""),
  description: z.string().default(""),
  /** Provider id (anthropic, openai, google, xai, local…). Empty = the default from setup. */
  provider: z.string().optional(),
  /** Model id for that provider. Empty = the provider's configured/default model. */
  model: z.string().optional(),
  temperature: z.number().min(0).max(2).default(0.2),
  maxOutputTokens: z.number().int().min(256).max(128_000).default(8000),
  /** Max screenshots/slices sent per call (cost control). */
  maxImages: z.number().int().min(0).max(20).default(6),
});
export type AgentSettings = z.infer<typeof AgentSettingsSchema>;

/** Settings a user may change (everything except the id). */
export const EDITABLE_SETTINGS = ["provider", "model", "temperature", "maxOutputTokens", "maxImages", "name", "description"] as const;
export type EditableSetting = (typeof EDITABLE_SETTINGS)[number];

export type AgentScope = "project" | "custom" | "user" | "builtin";

export interface Agent extends AgentSettings {
  /** Final system prompt: comments removed, partials included, security rule appended. */
  system: string;
  source: { scope: AgentScope; path: string };
  /** Problems found while loading (bad values, typos, unknown partials). The agent still runs, with defaults. */
  warnings: string[];
}

export type AgentSet = Record<AgentId, Agent>;

// ---------- folders ----------

export function builtinAgentsDir(): string {
  return findPackageDir("agents", "page-designer.md");
}

export function userAgentsDir(): string {
  return path.join(configDir(), "agents");
}

export function projectAgentsDir(projectDir: string): string {
  return path.join(path.resolve(projectDir), BRAND.workDir, "agents");
}

export function agentDirs(projectDir?: string): { scope: AgentScope; dir: string }[] {
  const dirs: { scope: AgentScope; dir: string }[] = [];
  if (projectDir) dirs.push({ scope: "project", dir: projectAgentsDir(projectDir) });
  const custom = process.env[`${BRAND.envPrefix}_AGENTS_DIR`];
  if (custom) dirs.push({ scope: "custom", dir: path.resolve(custom) });
  dirs.push({ scope: "user", dir: userAgentsDir() });
  dirs.push({ scope: "builtin", dir: builtinAgentsDir() });
  return dirs;
}

function findFile(rel: string, projectDir?: string): { scope: AgentScope; path: string } | undefined {
  for (const d of agentDirs(projectDir)) {
    const p = path.join(d.dir, rel);
    if (fs.existsSync(p)) return { scope: d.scope, path: p };
  }
  return undefined;
}

// ---------- loading ----------

const SHAPE = AgentSettingsSchema.shape;

function cleanSettings(id: string, data: Record<string, FrontValue>, file: string, warnings: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (!(k in SHAPE)) {
      warnings.push(`${file}: unknown setting "${k}" (ignored). Known: ${Object.keys(SHAPE).join(", ")}`);
      continue;
    }
    if (k === "id") {
      if (v !== undefined && v !== id) warnings.push(`${file}: id "${v}" does not match the file name; using "${id}".`);
      continue;
    }
    if (v === undefined) continue;
    const r = (SHAPE as Record<string, z.ZodType>)[k].safeParse(v);
    if (r.success) out[k] = r.data;
    else warnings.push(`${file}: "${k}: ${v}" is invalid (${r.error.issues[0]?.message}); using the default.`);
  }
  return out;
}

function renderBody(body: string, projectDir: string | undefined, warnings: string[], depth = 0): string {
  const text = body.replace(/<!--[\s\S]*?-->/g, "");
  const withPartials = text.replace(/\{\{>\s*([a-z0-9-]+)\s*\}\}/gi, (_m, name: string) => {
    if (name === "sections") return sectionCatalog();
    if (depth > 3) return "";
    const f = findFile(path.join("partials", `${name}.md`), projectDir);
    if (!f) {
      warnings.push(`Unknown include {{> ${name}}} (no partials/${name}.md); left out.`);
      return "";
    }
    return renderBody(parseFrontmatter(fs.readFileSync(f.path, "utf8")).body, projectDir, warnings, depth + 1);
  });
  return withPartials.replace(/\n{3,}/g, "\n\n").trim();
}

/** Load one agent with all overrides applied. */
export function loadAgent(id: string, opts: { projectDir?: string } = {}): Agent {
  const found = findFile(`${id}.md`, opts.projectDir);
  if (!found) throw new Error(`Unknown agent "${id}". Available: ${listAgentIds(opts.projectDir).join(", ")}`);
  const warnings: string[] = [];
  const file = path.basename(found.path);

  // defaults from the built-in file (if any), then the override's own values
  const builtinPath = path.join(builtinAgentsDir(), `${id}.md`);
  const builtin = fs.existsSync(builtinPath) ? parseFrontmatter(fs.readFileSync(builtinPath, "utf8")) : undefined;
  const own = found.path === builtinPath ? builtin! : parseFrontmatter(fs.readFileSync(found.path, "utf8"));
  const settings = AgentSettingsSchema.parse({
    ...(builtin ? cleanSettings(id, builtin.data, "built-in file", []) : {}),
    ...cleanSettings(id, own.data, file, warnings),
    id,
  });
  // an override may change only settings and keep the built-in prompt (empty body)
  let body = own.body.trim();
  if (!body && builtin) body = builtin.body;
  if (!body.trim()) warnings.push(`${file}: the prompt is empty.`);
  const system = `${renderBody(body, opts.projectDir, warnings)}\n\n${PROMPT_INJECTION_GUARD}`;
  return { ...settings, system, source: found, warnings };
}

/** The agents the conversion pipeline needs, loaded once. */
export function loadAgents(projectDir?: string): AgentSet {
  return Object.fromEntries(AGENT_IDS.map((id) => [id, loadAgent(id, { projectDir })])) as AgentSet;
}

/** All agent ids (built-in plus any extra files found in override folders). */
export function listAgentIds(projectDir?: string): string[] {
  const ids = new Set<string>(AGENT_IDS);
  for (const d of agentDirs(projectDir)) {
    if (!fs.existsSync(d.dir)) continue;
    for (const f of fs.readdirSync(d.dir)) if (/^[a-z][a-z0-9-]*\.md$/.test(f)) ids.add(f.slice(0, -3));
  }
  return [...ids];
}

export function listAgents(projectDir?: string): Agent[] {
  return listAgentIds(projectDir).map((id) => loadAgent(id, { projectDir }));
}

// ---------- customising ----------

function scopeDir(scope: "user" | "project", projectDir?: string): string {
  if (scope === "project") {
    if (!projectDir) throw new Error("A project folder is needed for project-level agents.");
    return projectAgentsDir(projectDir);
  }
  return userAgentsDir();
}

/**
 * Create an editable copy of an agent (if it does not exist yet) and return its path.
 * The copy starts from the agent currently in effect, so customisations build on each other.
 */
export function customizeAgent(id: string, scope: "user" | "project" = "user", projectDir?: string): string {
  const target = path.join(scopeDir(scope, projectDir), `${id}.md`);
  if (fs.existsSync(target)) return target;
  const current = findFile(`${id}.md`, scope === "project" ? projectDir : undefined);
  if (!current) throw new Error(`Unknown agent "${id}".`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(current.path, target);
  return target;
}

/** Remove a customised copy. Returns false when there was none. */
export function resetAgent(id: string, scope: "user" | "project" = "user", projectDir?: string): boolean {
  const target = path.join(scopeDir(scope, projectDir), `${id}.md`);
  if (!fs.existsSync(target)) return false;
  fs.rmSync(target);
  return true;
}

/** Change one setting of an agent (creates the customised copy when needed). Value "" clears it. */
export function setAgentSetting(id: string, key: string, value: string, scope: "user" | "project" = "user", projectDir?: string): string {
  if (!(EDITABLE_SETTINGS as readonly string[]).includes(key)) throw new Error(`"${key}" can't be set. Use one of: ${EDITABLE_SETTINGS.join(", ")}`);
  const trimmed = value.trim();
  let parsed: FrontValue = trimmed === "" ? undefined : trimmed;
  if (parsed !== undefined && /^(temperature|maxOutputTokens|maxImages)$/.test(key)) {
    parsed = Number(trimmed);
    if (Number.isNaN(parsed)) throw new Error(`${key} must be a number (got "${value}").`);
  }
  if (parsed !== undefined) {
    const r = (SHAPE as Record<string, z.ZodType>)[key].safeParse(parsed);
    if (!r.success) throw new Error(`Invalid ${key} "${value}": ${r.error.issues[0]?.message}`);
  }
  const file = customizeAgent(id, scope, projectDir);
  fs.writeFileSync(file, setFrontmatterValue(fs.readFileSync(file, "utf8"), key, parsed));
  return file;
}

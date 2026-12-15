import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import * as p from "@clack/prompts";
import open from "open";
import {
  type Agent,
  agentDirs,
  customizeAgent,
  EDITABLE_SETTINGS,
  listAgents,
  loadAgent,
  projectAgentsDir,
  resetAgent,
  setAgentSetting,
  userAgentsDir,
} from "../../agents/index.js";
import { listProviders, providerInfo, resolveApiKey, routeFor } from "../../ai/registry.js";
import { BRAND } from "../../brand.js";
import { type Config, loadConfig } from "../../core/config.js";
import { bail } from "../ui/prompt.js";
import { c } from "../ui/theme.js";

export interface AgentsOptions {
  /** Apply to one website project instead of all conversions */
  project?: string;
}

const SCOPE_LABEL: Record<string, string> = { builtin: "built-in", user: "yours", project: "this website", custom: `$${BRAND.envPrefix}_AGENTS_DIR` };

function routeLabel(cfg: Config, a: Agent): string {
  const r = routeFor(cfg, a);
  const own = a.provider || a.model ? "" : c.dim(" (default)");
  return `${providerInfo(r.provider).label} · ${r.model}${own}`;
}

function printTable(cfg: Config, agents: Agent[]) {
  const rows = agents.map((a) => {
    const r = routeFor(cfg, a);
    const where = SCOPE_LABEL[a.source.scope] ?? a.source.scope;
    const model = `${r.provider} · ${r.model}`;
    return `${c.bold(a.id.padEnd(14))} ${model.padEnd(34)} ${c.dim(where)}${a.warnings.length ? c.warn(`  ⚠ ${a.warnings.length}`) : ""}`;
  });
  p.note(rows.join("\n"), "AI agents");
  for (const a of agents) for (const w of a.warnings) p.log.warn(`${a.id}: ${w}`);
}

async function openInEditor(file: string): Promise<void> {
  const editor = process.env.VISUAL || process.env.EDITOR;
  if (editor && process.stdin.isTTY) {
    spawnSync(`${editor} "${file}"`, { shell: true, stdio: "inherit" });
    return;
  }
  await open(file).catch(() => {});
}

/** `site-converter agents [list|edit|set|reset|path]` */
export async function agentsCommand(sub: string | undefined, args: string[], opts: AgentsOptions = {}): Promise<number> {
  const cfg = loadConfig();
  const projectDir = opts.project ? path.resolve(opts.project) : undefined;
  const scope = projectDir ? "project" : "user";
  const need = (n: number, usage: string) => {
    if (args.length < n) throw new Error(`Usage: ${BRAND.slug} agents ${usage}`);
  };

  switch (sub) {
    case undefined:
      if (process.stdin.isTTY) return interactive(cfg, projectDir);
      printTable(cfg, listAgents(projectDir));
      return 0;
    case "list":
    case "ls":
      printTable(cfg, listAgents(projectDir));
      return 0;
    case "path":
    case "paths":
      for (const d of agentDirs(projectDir))
        console.log(`${SCOPE_LABEL[d.scope].padEnd(26)} ${d.dir}${fs.existsSync(d.dir) ? "" : c.dim("  (not created yet)")}`);
      return 0;
    case "show": {
      need(1, "show <agent>");
      const a = loadAgent(args[0], { projectDir });
      console.log(`${c.bold(a.name)} (${a.id}) · ${routeLabel(cfg, a)}\n${c.dim(a.source.path)}\n\n${a.system}`);
      return 0;
    }
    case "edit": {
      need(1, "edit <agent>");
      const file = customizeAgent(args[0], scope, projectDir);
      p.log.success(`Editing ${c.accent(file)}`);
      await openInEditor(file);
      return 0;
    }
    case "set": {
      need(3, `set <agent> <${EDITABLE_SETTINGS.join("|")}> <value>`);
      const file = setAgentSetting(args[0], args[1], args.slice(2).join(" "), scope, projectDir);
      p.log.success(`${args[0]}: ${args[1]} = ${args.slice(2).join(" ") || "(default)"}  ${c.dim(file)}`);
      return 0;
    }
    case "reset": {
      need(1, "reset <agent>");
      const done = resetAgent(args[0], scope, projectDir);
      p.log.info(done ? `${args[0]} is back to the built-in version.` : `${args[0]} had no ${scope === "project" ? "project" : "personal"} changes.`);
      return 0;
    }
    default:
      throw new Error(`Unknown action "${sub}". Use: list, show, edit, set, reset, path`);
  }
}

async function interactive(cfg: Config, projectDir: string | undefined): Promise<number> {
  let scope: "user" | "project" = projectDir ? "project" : "user";
  if (!projectDir && fs.existsSync(path.join(process.cwd(), "src", "data", "site.json"))) {
    const where = bail(
      await p.select({
        message: "Change agents for",
        options: [
          { value: "user", label: "All my conversions", hint: userAgentsDir() },
          { value: "project", label: "Only this website", hint: projectAgentsDir(process.cwd()) },
        ],
      }),
    );
    scope = where as "user" | "project";
    if (scope === "project") projectDir = process.cwd();
  }

  for (;;) {
    const agents = listAgents(projectDir);
    printTable(cfg, agents);
    const pick = bail(
      await p.select({
        message: "Choose an agent",
        options: [
          ...agents.map((a) => ({ value: a.id, label: a.name || a.id, hint: a.description.slice(0, 70) })),
          { value: "__folder", label: "Open my agents folder" },
          { value: "__done", label: "Done" },
        ],
      }),
    );
    if (pick === "__done") return 0;
    if (pick === "__folder") {
      const dir = scope === "project" && projectDir ? projectAgentsDir(projectDir) : userAgentsDir();
      fs.mkdirSync(dir, { recursive: true });
      p.log.info(dir);
      await open(dir).catch(() => {});
      continue;
    }
    await agentMenu(cfg, String(pick), scope, projectDir);
  }
}

async function agentMenu(cfg: Config, id: string, scope: "user" | "project", projectDir?: string) {
  for (;;) {
    const a = loadAgent(id, { projectDir });
    p.log.step(`${c.bold(a.name)} · ${routeLabel(cfg, a)} · temperature ${a.temperature} · max ${a.maxOutputTokens} tokens · ${a.maxImages} images`);
    const action = bail(
      await p.select({
        message: "What do you want to change?",
        options: [
          { value: "model", label: "AI model for this agent", hint: "e.g. a cheaper model for simple jobs" },
          { value: "prompt", label: "Edit the prompt (opens the file)" },
          { value: "settings", label: "Temperature, max tokens, screenshots" },
          ...(a.source.scope === scope || (scope === "user" && a.source.scope === "user") ? [{ value: "reset", label: "Reset to built-in" }] : []),
          { value: "back", label: "Back" },
        ],
      }),
    );
    if (action === "back") return;
    if (action === "prompt") {
      const file = customizeAgent(id, scope, projectDir);
      p.log.info(`Your copy: ${c.accent(file)}\nSave the file; the next conversion or edit uses it.`);
      await openInEditor(file);
    }
    if (action === "reset" && bail(await p.confirm({ message: `Delete your changes to ${a.name}?`, initialValue: false }))) {
      resetAgent(id, scope, projectDir);
      p.log.success("Back to the built-in version.");
    }
    if (action === "model") await chooseModel(cfg, a, scope, projectDir);
    if (action === "settings") {
      const key = bail(
        await p.select({
          message: "Setting",
          options: [
            { value: "temperature", label: `Temperature (${a.temperature})`, hint: "0 = precise, 1 = creative" },
            { value: "maxOutputTokens", label: `Max output tokens (${a.maxOutputTokens})` },
            { value: "maxImages", label: `Screenshots per call (${a.maxImages})`, hint: "fewer = cheaper, less accurate" },
          ],
        }),
      );
      const value = bail(await p.text({ message: `New ${String(key)}`, initialValue: String((a as any)[key as string]) }));
      try {
        setAgentSetting(id, String(key), value, scope, projectDir);
      } catch (e) {
        p.log.error((e as Error).message);
      }
    }
  }
}

async function chooseModel(cfg: Config, a: Agent, scope: "user" | "project", projectDir?: string) {
  const usable = listProviders().filter((d) => d.id !== "mock" && (!d.needsKey || resolveApiKey(cfg, d.id)));
  const prov = bail(
    await p.select({
      message: "Provider",
      options: [
        { value: "__default", label: `Default (${providerInfo(cfg.provider).label})`, hint: "follows `setup`" },
        ...usable.map((d) => ({ value: d.id, label: d.label })),
      ],
    }),
  );
  if (prov === "__default") {
    setAgentSetting(a.id, "provider", "", scope, projectDir);
    setAgentSetting(a.id, "model", "", scope, projectDir);
    p.log.success(`${a.name} uses the default model again.`);
    return;
  }
  const def = providerInfo(String(prov));
  const model = bail(
    await p.select({
      message: "Model",
      options: [...new Set([def.defaultModel, ...(def.suggestedModels ?? [])])]
        .map((m) => ({ value: m, label: m }))
        .concat([{ value: "__other", label: "Other…" }]),
    }),
  );
  const chosen = model === "__other" ? bail(await p.text({ message: "Model id", placeholder: def.defaultModel })) : String(model);
  setAgentSetting(a.id, "provider", String(prov), scope, projectDir);
  setAgentSetting(a.id, "model", chosen, scope, projectDir);
  p.log.success(`${a.name} → ${def.label} · ${chosen}`);
}

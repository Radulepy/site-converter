import * as p from "@clack/prompts";
import { listAgents } from "../../agents/index.js";
import { modelFor, priceFor, providerInfo, resolveApiKey, routeFor } from "../../ai/registry.js";
import { browserPath, installChromiumInBackground } from "../../core/browser.js";
import { configPath, hasConfig, loadConfig, maskKey } from "../../core/config.js";
import { hasGit, npm } from "../../core/exec.js";
import { spinner } from "../ui/prompt.js";
import { c } from "../ui/theme.js";

export async function doctorCommand(opts: { fix?: boolean } = {}): Promise<boolean> {
  const rows: [string, boolean | "warn", string][] = [];
  const major = Number(process.versions.node.split(".")[0]);
  rows.push(["Node.js", major >= 20, `v${process.versions.node}${major < 20 ? " (need 20+)" : ""}`]);
  const n = await npm(["--version"], process.cwd(), undefined, 30_000);
  rows.push(["npm", n.code === 0, n.code === 0 ? n.output.trim().split("\n").pop()! : "not found (needed to build sites)"]);
  rows.push(["git", (await hasGit()) ? true : "warn", (await hasGit()) ? "found" : "not found (optional: edit history and GitHub deploy)"]);
  let b = browserPath();
  if (!b && opts.fix) {
    const s = spinner();
    s.start("Downloading Chromium…");
    const ok = await installChromiumInBackground((l) => s.message(l.slice(0, 70)));
    s.stop(ok ? "Chromium installed" : "Chromium download failed");
    b = browserPath();
  }
  rows.push(["Browser", !!b, b || "none found: install Chrome/Edge or run `doctor --fix`"]);
  if (!hasConfig()) {
    rows.push(["AI provider", false, "not set up: run `setup`"]);
  } else {
    const cfg = loadConfig();
    const info = providerInfo(cfg.provider);
    const key = resolveApiKey(cfg, cfg.provider);
    const model = modelFor(cfg);
    rows.push(["AI provider", !(info.needsKey && !key), `${info.label} · ${model} · key ${info.needsKey ? maskKey(key) : "not needed"}`]);
    const price = priceFor(cfg, cfg.provider, model);
    rows.push([
      "Pricing",
      price ? true : "warn",
      price ? `$${price.input}/$${price.output} per M tokens · cap $${cfg.costCapUsd}/site` : "unknown for this model (costs shown as tokens only)",
    ]);
    rows.push(["Config", true, configPath()]);
    // agents: customised files, routing problems, invalid settings
    try {
      const agents = listAgents();
      const custom = agents.filter((a) => a.source.scope !== "builtin");
      const issues = agents.flatMap((a) => [...a.warnings, ...routeFor(cfg, a).warnings].map((w) => `${a.id}: ${w}`));
      rows.push([
        "AI agents",
        issues.length ? "warn" : true,
        `${agents.length} agents${custom.length ? `, customised: ${custom.map((a) => a.id).join(", ")}` : ", all built-in"}${issues.length ? ` · ${issues.join(" · ")}` : ""}`,
      ]);
    } catch (e) {
      rows.push(["AI agents", false, (e as Error).message]);
    }
  }
  const lines = rows.map(([name, ok, msg]) => `${ok === true ? c.ok("✓") : ok === "warn" ? c.warn("!") : c.err("✗")} ${name.padEnd(12)} ${c.dim(msg)}`);
  p.note(lines.join("\n"), "Doctor");
  return rows.every(([, ok]) => ok !== false);
}

import fs from "node:fs";
import path from "node:path";
import open from "open";
import { loadConfig, saveConfig } from "../../core/config.js";
import { Project } from "../../core/project.js";
import { websitesDir } from "../../core/workspace.js";
import { deployWarnings, getDeployTarget, listDeployTargets } from "../../deploy/index.js";
import { clackPrompter as ui } from "../ui/prompter.js";
import { c } from "../ui/theme.js";

export async function deployCommand(dir = process.cwd(), targetId?: string): Promise<void> {
  // a folder path, or a website name inside the websites folder
  const named = path.join(websitesDir(loadConfig()), dir);
  const project = new Project(fs.existsSync(path.join(path.resolve(dir), "src", "data", "site.json")) || !fs.existsSync(named) ? path.resolve(dir) : named);
  if (!fs.existsSync(project.siteJsonPath)) {
    ui.warn("No converted website found in this folder.");
    return;
  }
  const cfg = loadConfig();

  const warnings = deployWarnings(project.pages(), project.site());
  if (warnings.length) ui.note(warnings.map((w) => `${w.level === "warn" ? c.warn("!") : c.dim("i")} ${w.message}`).join("\n"), "Before publishing");
  if (warnings.some((w) => w.level === "warn") && !(await ui.confirm({ message: "Publish anyway?", initialValue: true }))) return;

  const id =
    targetId ||
    (await ui.select({
      message: "Where should the website go?",
      options: [...listDeployTargets().map((t) => ({ value: t.id, label: t.label, hint: t.hint })), { value: "later", label: "Not now" }],
    }));
  if (id === "later") return;

  try {
    const r = await getDeployTarget(id).deploy({ project, cfg, ui, saveConfig });
    const lines = [r.url && `Website: ${c.accent(r.url)}`, ...(r.links || []).map((l) => `${l.label}: ${l.url}`), r.message && `\n${r.message}`].filter(
      Boolean,
    );
    ui.note(lines.join("\n"), "Done");
    const toOpen = r.links?.find((l) => /build log/i.test(l.label))?.url || r.url;
    if (toOpen && /^https?:/.test(toOpen)) await open(toOpen).catch(() => {});
  } catch (e) {
    ui.warn(`Deploy failed: ${(e as Error).message}`);
  }
}

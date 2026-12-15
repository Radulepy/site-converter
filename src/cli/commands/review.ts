import fs from "node:fs";
import path from "node:path";
import * as p from "@clack/prompts";
import open from "open";
import { AIClient, CostCapError } from "../../ai/client.js";
import type { Config } from "../../core/config.js";
import type { Project } from "../../core/project.js";
import { applyEdit, undoLast } from "../../edit/edit.js";
import { buildSite, type PreviewServer, startPreview } from "../../generate/build.js";
import { bail as bail0, spinner } from "../ui/prompt.js";
import { c } from "../ui/theme.js";
import { deployCommand } from "./deploy.js";

const bail = <T>(v: T) => bail0(v, "Bye. Your project is saved; run `site-converter edit` in its folder to continue.");

/** The "is it how you want it?" loop: preview in the browser, chat edits, undo, deploy. */
export async function reviewLoop(project: Project, cfg: Config, existing?: PreviewServer, opts: { openBrowser?: boolean } = {}): Promise<void> {
  const ai = new AIClient(cfg, project.work);
  let preview = existing;
  if (!preview) {
    if (!fs.existsSync(path.join(project.distDir, "index.html"))) {
      const s = spinner();
      s.start("Building the website…");
      const b = await buildSite(project);
      if (!b.ok) {
        s.error("Build failed");
        p.log.error(b.output.slice(-2000));
        return;
      }
      s.stop("Built");
    }
    preview = await startPreview(project, { liveReload: true });
  }
  p.log.success(`Preview: ${c.accent(preview.url)} ${c.dim("(opens in your browser; refreshes after each change)")}`);
  if (opts.openBrowser !== false) await open(preview.url).catch(() => {});
  const report = path.join(project.work, "report.html");

  try {
    for (;;) {
      const action = bail(
        await p.select({
          message: "Is the website how you want it?",
          options: [
            { value: "ok", label: "Yes, looks good: prepare for deployment" },
            { value: "edit", label: "Needs changes: tell the AI what to change" },
            { value: "open", label: "Open the preview again" },
            ...(fs.existsSync(report) ? [{ value: "report", label: "Open the conversion report (side-by-side screenshots)" }] : []),
            { value: "undo", label: "Undo the last change" },
            { value: "exit", label: "Exit (project is saved)" },
          ],
        }),
      );
      if (action === "exit") break;
      if (action === "open") {
        await open(preview.url).catch(() => {});
        continue;
      }
      if (action === "report") {
        await open(report).catch(() => {});
        continue;
      }
      if (action === "ok") {
        await preview.close();
        preview = undefined;
        await deployCommand(project.dir);
        return;
      }
      if (action === "undo") {
        const s = spinner();
        s.start("Undoing…");
        const undone = await undoLast(project);
        if (!undone) {
          s.stop("Nothing to undo.");
          continue;
        }
        const b = await buildSite(project);
        if (b.ok) {
          preview.reload();
          s.stop(`Undone: ${undone}`);
        } else {
          s.error("Build failed after undo");
          p.log.error(b.output.slice(-1500));
        }
        continue;
      }
      if (action === "edit") {
        if (ai.isMock) {
          p.log.warn("Chat edits need an AI provider. Run `site-converter setup` to choose one, or edit src/data/*.json by hand.");
          continue;
        }
        const pages = project.pages().sort((a, b) => a.path.localeCompare(b.path));
        const focus = bail(
          await p.select({
            message: "Which page?",
            options: [
              { value: "", label: "Let the AI figure it out (or the whole site)" },
              ...pages.slice(0, 40).map((pg) => ({ value: pg.path, label: `${pg.path}  ${c.dim(pg.title || "")}` })),
            ],
          }),
        );
        const instruction = bail(
          await p.text({
            message: "What should change?",
            placeholder: 'e.g. "make the header dark blue", "add a FAQ with 3 questions about prices", "bigger hero image on mobile"',
            validate: (v) => ((v || "").trim().length < 3 ? "Describe the change" : undefined),
          }),
        );
        const s = spinner();
        s.start("AI is editing…");
        try {
          const before = ai.spentUsd();
          const shotId = pages.find((pg) => pg.path === focus)?.id;
          const shot = shotId ? path.join(project.work, "shots-new", `${shotId}.desktop.tile0.jpg`) : undefined;
          const r = await applyEdit({ project, cfg, ai, instruction, focusPath: focus || undefined, screenshot: shot });
          if (!r.changed.length) {
            s.stop(`No changes: ${r.summary}`);
            continue;
          }
          s.message("Rebuilding…");
          const b = await buildSite(project);
          if (!b.ok) {
            s.error("Build failed: undoing this edit");
            p.log.error(b.output.slice(-1200));
            await undoLast(project);
            await buildSite(project);
            continue;
          }
          preview.reload();
          const cost = ai.spentUsd() - before;
          s.stop(`${c.ok("Done:")} ${r.summary} ${c.dim(`(${r.changed.join(", ")}${ai.price ? ` · $${cost.toFixed(3)}` : ""})`)}`);
        } catch (e: any) {
          s.error(e instanceof CostCapError ? e.message : `Edit failed: ${String(e?.message || e).slice(0, 300)}`);
        }
      }
    }
  } finally {
    await preview?.close();
  }
}

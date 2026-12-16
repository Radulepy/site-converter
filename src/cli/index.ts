import fs from "node:fs";
import path from "node:path";
import * as p from "@clack/prompts";
import { Command } from "commander";
import open from "open";
import { modelFor, providerInfo } from "../ai/registry.js";
import { BRAND } from "../brand.js";
import { hasConfig, loadConfig, type ProviderId } from "../core/config.js";
import { Project } from "../core/project.js";
import { ensureOutputFolders, exportsDir, listProjects, outputRoot, websitesDir } from "../core/workspace.js";
import { buildSite, startPreview } from "../generate/build.js";
import { agentsCommand } from "./commands/agents.js";
import { convertCommand } from "./commands/convert.js";
import { deployCommand } from "./commands/deploy.js";
import { doctorCommand } from "./commands/doctor.js";
import { reviewLoop } from "./commands/review.js";
import { setupCommand } from "./commands/setup.js";
import { spinner } from "./ui/prompt.js";
import { printBugReport, updateNotice } from "./ui/support.js";
import { banner, c, VERSION } from "./ui/theme.js";

// AI SDK warnings (deprecations, unsupported settings) would print over the spinner; show them only when debugging
if (!process.env.DEBUG) (globalThis as any).AI_SDK_LOG_WARNINGS = false;

// A malformed web server must never crash the whole tool (Node's HTTP client can assert on broken responses).
process.on("uncaughtException", (err: any) => {
  if (err?.code === "ERR_ASSERTION" && /undici/.test(String(err?.stack))) {
    console.error(c.warn("\n! A website sent a malformed response; it was ignored."));
    return;
  }
  console.error(c.err(`\n✗ ${err?.message || err}`));
  printBugReport(err);
  process.exit(1);
});

/** A project by folder path, or by name inside the websites folder ("psiholog-augsburg.com"). */
function findProject(dir?: string): Project | null {
  const cfg = hasConfig() ? loadConfig() : undefined;
  for (const d of [path.resolve(dir || process.cwd()), ...(dir ? [path.join(websitesDir(cfg), dir)] : [])])
    if (fs.existsSync(path.join(d, "src", "data", "site.json"))) return new Project(d);
  return null;
}

async function mainMenu() {
  console.log(banner());
  p.intro(c.bold(`${BRAND.name}`));
  const update = updateNotice(); // in the background while the menu shows
  const cfg = hasConfig() ? loadConfig() : null;
  if (cfg) p.log.info(c.dim(`AI: ${providerInfo(cfg.provider).label} · ${modelFor(cfg)} · cap $${cfg.costCapUsd}/site`));
  const here = findProject();
  const action = await p.select({
    message: "What would you like to do?",
    options: [
      { value: "convert", label: "Convert a website", hint: "paste a URL" },
      ...(here ? [{ value: "edit", label: `Continue with ${path.basename(here.dir)}`, hint: "review, edit, deploy" }] : []),
      {
        value: "open",
        label: "Open a converted website",
        hint: listProjects(cfg ?? undefined).length ? `${listProjects(cfg ?? undefined).length} in your websites folder` : "",
      },
      { value: "folder", label: "Show my websites and exports folder", hint: outputRoot(cfg ?? undefined) },
      { value: "setup", label: "AI provider & settings" },
      { value: "agents", label: "AI agents (prompts & models)", hint: "one file per agent" },
      { value: "doctor", label: "Check my computer (doctor)" },
      { value: "exit", label: "Exit" },
    ],
  });
  if (p.isCancel(action) || action === "exit") {
    const u = await update;
    p.outro(u ? c.dim(u) : "Bye!");
    return;
  }
  if (action === "convert") {
    await convertCommand(undefined);
    return;
  }
  if (action === "setup") {
    await setupCommand();
    p.outro("Settings saved.");
    return;
  }
  if (action === "doctor") {
    await doctorCommand({ fix: true });
    return;
  }
  if (action === "agents") {
    await agentsCommand(undefined, []);
    p.outro("Saved.");
    return;
  }
  if (action === "edit" && here) {
    await reviewLoop(here, loadConfig());
    return;
  }
  if (action === "folder") {
    const root = ensureOutputFolders(cfg ?? undefined);
    p.log.info(`Websites: ${websitesDir(cfg ?? undefined)}\nExports:  ${exportsDir(cfg ?? undefined)}`);
    await open(root).catch(() => {});
    p.outro("Change the location with setup.");
    return;
  }
  if (action === "open") {
    const projects = listProjects(cfg ?? undefined);
    let dir: string | symbol = "__other";
    if (projects.length)
      dir = await p.select({
        message: "Which website?",
        options: [
          ...projects.map((x) => ({ value: x.dir, label: x.name, hint: new Date(x.modified).toLocaleDateString() })),
          { value: "__other", label: "Another folder…" },
        ],
      });
    if (p.isCancel(dir)) return;
    if (dir === "__other") dir = await p.text({ message: "Project folder", placeholder: websitesDir(cfg ?? undefined) });
    if (p.isCancel(dir)) return;
    const proj = findProject(String(dir));
    if (!proj) {
      p.log.error("No converted website in that folder.");
      return;
    }
    await reviewLoop(proj, loadConfig());
  }
}

const program = new Command();
program.name(BRAND.slug).description(`${BRAND.name}: ${BRAND.tagline}. By ${BRAND.author}.`).version(VERSION, "-v, --version").action(mainMenu);

program
  .command("convert")
  .argument("[url]", "website to convert")
  .description("Convert a website into a fast static site (capture → AI rebuild → review → deploy)")
  .option("-o, --out <dir>", "output folder")
  .option("-m, --max-pages <n>", "pages to capture with screenshots (0 = all, default 150)", (v) => parseInt(v, 10))
  .option("-d, --max-depth <n>", "clicks from the homepage to follow (0 = unlimited, default)", (v) => parseInt(v, 10))
  .option("-p, --provider <id>", "AI provider: anthropic | openai | google | xai | local | mock")
  .option("-y, --yes", "no questions (use defaults)")
  .option("--no-open", "don't open the browser")
  .option("--no-review", "stop after building (no review/edit/deploy prompts)")
  .option("--no-cache", "don't reuse earlier AI answers for identical requests")
  .option("--resume", "rebuild from the capture saved in the output folder (no new crawl)")
  .option("--json", "print progress as JSON lines for scripts and CI (no questions)")
  .action(async (url, o) => {
    if (!o.json) {
      console.log(banner());
      p.intro(c.bold("Convert a website"));
    }
    const code = await convertCommand(url, {
      out: o.out,
      maxPages: o.maxPages,
      maxDepth: o.maxDepth,
      provider: o.provider as ProviderId,
      yes: o.yes,
      open: o.open,
      review: o.review,
      cache: o.cache,
      resume: o.resume,
      json: o.json,
    });
    if (!o.json) {
      p.outro(code === 0 ? "Done." : "Finished with errors.");
      const update = await updateNotice();
      if (update) console.log(c.dim(update));
    }
    process.exit(code);
  });

program
  .command("edit")
  .argument("[dir]", "project folder", ".")
  .description("Review the converted website, ask the AI for changes, undo, deploy")
  .action(async (dir) => {
    console.log(banner());
    const proj = findProject(dir);
    if (!proj) {
      p.log.error("No converted website in this folder.");
      process.exit(1);
    }
    p.intro(c.bold(`Editing ${path.basename(proj.dir)}`));
    await reviewLoop(proj, loadConfig());
    p.outro("Saved.");
  });

program
  .command("preview")
  .argument("[dir]", "project folder", ".")
  .description("Build and open the website locally")
  .action(async (dir) => {
    const proj = findProject(dir);
    if (!proj) {
      p.log.error("No converted website in this folder.");
      process.exit(1);
    }
    const s = spinner();
    s.start("Building…");
    const b = await buildSite(proj);
    if (!b.ok) {
      s.error("Build failed");
      console.error(b.output.slice(-2000));
      process.exit(1);
    }
    const srv = await startPreview(proj);
    s.stop(`Preview running at ${c.accent(srv.url)} ${c.dim("(Ctrl+C to stop)")}`);
    await open(srv.url).catch(() => {});
  });

program
  .command("deploy")
  .argument("[dir]", "project folder", ".")
  .option("-t, --target <target>", "github | vercel | zip")
  .description("Publish the website to GitHub Pages or Vercel, or export a ZIP")
  .action(async (dir, o) => {
    console.log(banner());
    p.intro(c.bold("Deploy"));
    await deployCommand(dir, o.target);
    p.outro("Bye!");
  });

program
  .command("setup")
  .description("Choose the AI provider, API key, model and spending cap")
  .action(async () => {
    console.log(banner());
    p.intro(c.bold("Setup"));
    await setupCommand();
    p.outro("Ready. Run: " + c.accent(`${BRAND.slug} convert <url>`));
  });

program
  .command("agents")
  .argument("[action]", "list | show | edit | set | reset | path")
  .argument("[args...]", "agent id, setting and value")
  .option("--project [dir]", "change agents for one website project instead of all conversions")
  .description("See and customise the AI agents (one file each: prompt + model + settings)")
  .addHelpText(
    "after",
    `
Examples:
  $ ${BRAND.slug} agents                              interactive
  $ ${BRAND.slug} agents set analyzer model claude-haiku-5-5
  $ ${BRAND.slug} agents set page-designer provider openai
  $ ${BRAND.slug} agents edit page-designer          opens your copy of the prompt
  $ ${BRAND.slug} agents reset page-designer`,
  )
  .action(async (action, args, o) => {
    try {
      const code = await agentsCommand(action, args ?? [], { project: o.project === true ? "." : o.project });
      process.exit(code);
    } catch (e) {
      console.error(c.err(`✗ ${(e as Error).message}`));
      process.exit(1);
    }
  });

program
  .command("folder")
  .description("Open the folder with your converted websites and ZIP exports")
  .action(async () => {
    const cfg = hasConfig() ? loadConfig() : undefined;
    const root = ensureOutputFolders(cfg);
    console.log(`Websites: ${websitesDir(cfg)}\nExports:  ${exportsDir(cfg)}`);
    for (const x of listProjects(cfg)) console.log(`  ${x.name}`);
    await open(root).catch(() => {});
  });

program
  .command("doctor")
  .option("--fix", "install what is missing: a private Node.js for building websites, a browser")
  .description("Check and fix what the tool needs: Node.js, npm, git, browser, AI settings")
  .action(async (o) => {
    const ok = await doctorCommand({ fix: o.fix });
    process.exit(ok ? 0 : 1);
  });

program.parseAsync(process.argv).catch((e) => {
  console.error(c.err(`✗ ${e?.message || e}`));
  process.exit(1);
});

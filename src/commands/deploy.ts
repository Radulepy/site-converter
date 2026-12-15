import fs from "node:fs";
import path from "node:path";
import * as p from "@clack/prompts";
import open from "open";
import { loadConfig, saveConfig, maskKey } from "../core/config.js";
import { Project } from "../core/project.js";
import { buildSite } from "../generate/build.js";
import { deployGithub, ghCliToken } from "../deploy/github.js";
import { deployVercel } from "../deploy/vercel.js";
import { zipDir } from "../deploy/zip.js";
import { saveVersion } from "../edit/edit.js";
import { c } from "../ui/theme.js";
import { bail, spinner } from "../ui/prompt.js";


const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "website";

/** Checks shown before publishing. Returns false if the user wants to stop. */
async function preflight(project: Project): Promise<boolean> {
  const site = project.site<any>();
  const hasForm = project.pages().some((pg) => JSON.stringify(pg.sections || []).includes('"type":"contact"'));
  const notes: string[] = [];
  if (hasForm && !site.forms?.endpoint) notes.push(`${c.warn("!")} The contact form is ${c.bold("not connected")} yet: visitors will see a "not connected" note.\n   Set ${c.accent("forms.endpoint")} in src/data/site.json when your form backend is ready.`);
  if (site.credit !== false) notes.push(`${c.dim("i")} A tiny "Built with … by KronWeb.ro" line is in the footer (remove: "credit": false in site.json).`);
  if (notes.length) p.note(notes.join("\n"), "Before publishing");
  if (hasForm && !site.forms?.endpoint) {
    return bail(await p.confirm({ message: "Publish anyway?", initialValue: true }));
  }
  return true;
}

export async function deployCommand(dir = process.cwd(), target?: string): Promise<void> {
  const project = new Project(path.resolve(dir));
  if (!fs.existsSync(project.siteJsonPath)) { p.log.error("No converted website found in this folder."); return; }
  const cfg = loadConfig();
  if (!(await preflight(project))) return;

  const choice = target || bail(await p.select({
    message: "Where should the website go?",
    options: [
      { value: "github", label: "GitHub Pages", hint: "free hosting, repo with the source code" },
      { value: "vercel", label: "Vercel", hint: "free hosting, fast global CDN" },
      { value: "zip", label: "Download as ZIP", hint: "upload to any hosting (cPanel/FTP)" },
      { value: "later", label: "Not now" },
    ],
  }));
  if (choice === "later") return;

  const site = project.site<any>();
  const s = spinner();

  if (choice === "zip") {
    s.start("Building…");
    const b = await buildSite(project);
    if (!b.ok) { s.error("Build failed"); p.log.error(b.output.slice(-1500)); return; }
    const out = path.join(project.dir, `${slugify(site.name)}-website.zip`);
    const z = zipDir(project.distDir, out);
    s.stop(`ZIP ready: ${c.accent(out)} ${c.dim(`(${z.files} files, ${(z.bytes / 1024 / 1024).toFixed(1)} MB)`)}`);
    p.log.info("Upload the contents of the ZIP to your hosting's public folder (often public_html).");
    return;
  }

  if (choice === "github") {
    let token = process.env.GITHUB_TOKEN || cfg.github?.token || (await ghCliToken());
    if (!token) {
      p.log.info(`Create a token at ${c.accent("https://github.com/settings/tokens/new?scopes=repo,workflow&description=site-converter")} (scopes: repo, workflow).`);
      token = bail(await p.password({ message: "GitHub token", mask: "•" })).trim();
      if (bail(await p.confirm({ message: "Remember this token on this computer?", initialValue: true }))) { cfg.github = { ...cfg.github, token }; saveConfig(cfg); }
    } else p.log.info(`Using GitHub token ${maskKey(token)}`);
    const repo = bail(await p.text({ message: "Repository name", initialValue: slugify(site.name), validate: (v) => (/^[A-Za-z0-9._-]+$/.test(v || "") ? undefined : "Letters, numbers, - _ . only") }));
    const domain = bail(await p.text({ message: "Custom domain (optional, e.g. www.example.com)", placeholder: "leave empty to use username.github.io" }));
    const isPrivate = bail(await p.confirm({ message: "Make the repository private? (GitHub Pages on private repos needs a paid plan)", initialValue: false }));
    s.start("Publishing to GitHub…");
    try {
      const r = await deployGithub({ project, token, repo, isPrivate, customDomain: domain?.trim() || undefined, onStatus: (m) => s.message(m) });
      s.stop(c.ok("Published to GitHub ✓"));
      project.saveState({ step: "deployed", deploy: { ...(project.exists() ? project.state().deploy : {}), github: { repo: r.repoUrl, url: r.siteUrl } } });
      p.note(`Repository: ${c.accent(r.repoUrl)}\nWebsite:    ${c.accent(r.siteUrl)}  ${c.dim("(live in 1–2 minutes)")}\nBuild log:  ${r.actionsUrl}${domain ? `\n\nDNS: point ${domain} to GitHub Pages (CNAME → <user>.github.io).` : ""}`, "Done");
      await open(r.actionsUrl).catch(() => {});
    } catch (e: any) { s.error("GitHub deploy failed"); p.log.error(String(e?.message || e)); }
    return;
  }

  if (choice === "vercel") {
    let token = process.env.VERCEL_TOKEN || cfg.vercel?.token;
    if (!token) {
      p.log.info(`Create a token at ${c.accent("https://vercel.com/account/tokens")}`);
      token = bail(await p.password({ message: "Vercel token", mask: "•" })).trim();
      if (bail(await p.confirm({ message: "Remember this token on this computer?", initialValue: true }))) { cfg.vercel = { ...cfg.vercel, token }; saveConfig(cfg); }
    }
    const name = bail(await p.text({ message: "Project name (becomes name.vercel.app)", initialValue: slugify(site.name), validate: (v) => (/^[a-z0-9-]{1,52}$/.test(v || "") ? undefined : "lowercase letters, numbers and -") }));
    s.start("Building…");
    const url = `https://${name}.vercel.app`;
    if (!site.url || /example\.com|127\.0\.0\.1|localhost/.test(site.url) || site.url === project.readJson(project.capturePath)?.origin) {
      site.url = url;
      project.writeJson(project.siteJsonPath, site);
    }
    const b = await buildSite(project);
    if (!b.ok) { s.error("Build failed"); p.log.error(b.output.slice(-1500)); return; }
    try {
      s.message("Uploading to Vercel…");
      const r = await deployVercel({ project, token, name, teamId: cfg.vercel?.teamId, onStatus: (m) => s.message(m) });
      s.stop(c.ok("Published to Vercel ✓"));
      await saveVersion(project, "Deploy to Vercel");
      project.saveState({ step: "deployed", deploy: { ...(project.exists() ? project.state().deploy : {}), vercel: { project: name, url: r.siteUrl } } });
      p.note(`Website: ${c.accent(r.siteUrl)}\nThis deployment: ${r.deploymentUrl}\n\nCustom domain: add it in the Vercel dashboard → Project → Domains.`, "Done");
      await open(r.siteUrl).catch(() => {});
    } catch (e: any) { s.error("Vercel deploy failed"); p.log.error(String(e?.message || e)); }
  }
}

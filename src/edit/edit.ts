import fs from "node:fs";
import path from "node:path";
import { loadAgent } from "../agents/index.js";
import type { AIClient, AIImage } from "../ai/client.js";
import type { Config } from "../core/config.js";
import { git, hasGit } from "../core/exec.js";
import type { Project } from "../core/project.js";
import { sanitizeCss } from "../core/safety.js";
import { scopeCss } from "../generate/compose.js";
import { cleanHtml, makeRewriter, sanitizeSpec } from "../generate/content.js";
import { EditSchema, type EditSpec } from "../generate/spec.js";
import { ensureContrast } from "../generate/theme.js";

/** Save a version of the site's data (git commit). Works without git too (copies to .site-converter/versions). */
export async function saveVersion(project: Project, message: string): Promise<void> {
  if (await hasGit()) {
    if (!fs.existsSync(path.join(project.dir, ".git"))) {
      await git(["init", "-q", "-b", "main"], project.dir);
      await git(["config", "user.name", "Site Converter"], project.dir);
      await git(["config", "user.email", "site-converter@localhost"], project.dir);
    }
    await git(["add", "-A"], project.dir);
    await git(["commit", "-q", "-m", message, "--allow-empty"], project.dir);
    return;
  }
  const dir = path.join(project.work, "versions", String(Date.now()));
  fs.mkdirSync(dir, { recursive: true });
  fs.cpSync(project.dataDir, path.join(dir, "data"), { recursive: true });
  fs.writeFileSync(path.join(dir, "message.txt"), message);
}

export async function listVersions(project: Project): Promise<{ id: string; message: string }[]> {
  if (fs.existsSync(path.join(project.dir, ".git"))) {
    const r = await git(["log", "--pretty=format:%h\t%s", "-n", "20"], project.dir);
    return r.output
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        const [id, ...m] = l.split("\t");
        return { id, message: m.join("\t") };
      });
  }
  const dir = path.join(project.work, "versions");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .sort()
    .reverse()
    .map((id) => ({ id, message: fs.readFileSync(path.join(dir, id, "message.txt"), "utf8") }));
}

/** Undo the last edit by restoring the previous version of src/ and public/. */
export async function undoLast(project: Project): Promise<string | null> {
  const versions = await listVersions(project);
  if (versions.length < 2) return null;
  if (fs.existsSync(path.join(project.dir, ".git"))) {
    await git(["checkout", versions[1].id, "--", "src", "public"], project.dir);
    await saveVersion(project, `Undo: ${versions[0].message}`);
    return versions[0].message;
  }
  const prev = path.join(project.work, "versions", versions[1].id, "data");
  fs.rmSync(project.dataDir, { recursive: true, force: true });
  fs.cpSync(prev, project.dataDir, { recursive: true });
  fs.rmSync(path.join(project.work, "versions", versions[0].id), { recursive: true, force: true });
  return versions[0].message;
}

/** Words that show the owner explicitly wants to change a legal text. */
const LEGAL_REQUEST =
  /\b(legal|impressum|imprint|privacy|datenschutz|gdpr|dsgvo|rgpd|terms|termeni|conditii|condiții|agb|cookie|confidentialitate|confidențialitate|anpc|copyright|cui|vat|ust|disclaimer|haftungsausschluss|widerruf)\b/i;

function mentionsPage(instruction: string, page: { path?: string; title?: string }): boolean {
  const i = instruction.toLowerCase();
  return (
    (!!page.path && page.path !== "/" && i.includes(page.path.toLowerCase())) || (!!page.title && page.title.length > 3 && i.includes(page.title.toLowerCase()))
  );
}

function originOf(url: string | undefined): string {
  try {
    return new URL(url || "https://example.com").origin;
  } catch {
    return "https://example.com";
  }
}

function pickPages(project: Project, instruction: string, focusPath?: string): any[] {
  const pages = project.pages();
  const text = instruction.toLowerCase();
  const picked = pages.filter(
    (p) =>
      (focusPath && p.path === focusPath) ||
      (p.path !== "/" && text.includes(p.path.replace(/\//g, " ").trim().toLowerCase())) ||
      (p.title && text.includes(String(p.title).toLowerCase())),
  );
  if (!picked.length) {
    const home = pages.find((p) => p.path === "/");
    if (home && !/\b(all pages|every page|header|footer|menu|colou?r|font|logo)\b/.test(text)) picked.push(home);
  }
  return picked.slice(0, 3);
}

/** Apply an AI edit. Returns the summary and the list of changed files. */
export async function applyEdit(opts: {
  project: Project;
  cfg: Config;
  ai: AIClient;
  instruction: string;
  focusPath?: string;
  screenshot?: string;
}): Promise<{ summary: string; changed: string[] }> {
  const { project, ai } = opts;
  if (ai.isMock)
    throw new Error("Editing with chat needs an AI provider. Run `site-converter setup` and choose Claude, OpenAI, Gemini, Grok or a local model.");
  const site = project.site<any>();
  const pages = pickPages(project, opts.instruction, opts.focusPath);
  const all = project.pages().map((p) => ({ id: p.id, path: p.path, title: p.title, kind: p.kind, sections: (p.sections || []).map((s: any) => s.type) }));
  const images: AIImage[] = [];
  if (opts.screenshot && fs.existsSync(opts.screenshot))
    images.push({ data: fs.readFileSync(opts.screenshot), mediaType: "image/jpeg", width: 1366, height: 1100, label: "Current page (top)" });
  const edit = await ai.json<EditSpec>({
    task: "edit",
    agent: loadAgent("site-editor", { projectDir: project.dir }),
    schema: EditSchema,
    logDir: path.join(project.work, "ai-log"),
    images,
    text: [
      `Owner's request: """${opts.instruction}"""`,
      `site.json (global): ${JSON.stringify({ name: site.name, description: site.description, nav: site.nav, footer: site.footer, business: site.business, theme: site.theme })}`,
      `All pages: ${JSON.stringify(all)}`,
      `Full JSON of the most relevant pages:\n${pages.map((p) => JSON.stringify(p)).join("\n\n")}`,
    ].join("\n\n"),
  });
  if (!edit) return { summary: "No change.", changed: [] };
  // AI output is untrusted: sanitize HTML, links, media and CSS before writing
  const rw = makeRewriter({ origin: originOf(site.url), media: {} });
  let contrastNote = "";
  const asksLegal = LEGAL_REQUEST.test(opts.instruction);
  const changed: string[] = [];
  if (edit.site) {
    const s = edit.site;
    if (s.theme) {
      site.theme = { ...site.theme, ...s.theme, colors: { ...site.theme.colors, ...(s.theme.colors || {}) } };
      site.theme.customCss = sanitizeCss(site.theme.customCss);
      const adjusted = ensureContrast(site.theme.colors);
      if (adjusted.length) contrastNote = ` (${adjusted.join(", ")} adjusted so text stays readable)`;
    }
    for (const k of ["name", "description"] as const) if (s[k] !== undefined) site[k] = s[k];
    if (s.nav) site.nav = s.nav.map((n) => ({ label: n.label, href: rw.link(n.href) }));
    if (s.footer) {
      const keepLegal = { legal: site.footer?.legal, badges: site.footer?.badges };
      site.footer = { ...site.footer, ...s.footer };
      // legal footer lines and badges are exact copies: only an explicit request may change them
      if (!asksLegal) Object.assign(site.footer, keepLegal);
      if (s.footer.text !== undefined) site.footer.text = cleanHtml(s.footer.text, rw);
      if (s.footer.links) site.footer.links = s.footer.links.map((l) => ({ label: l.label, href: rw.link(l.href) }));
    }
    if (s.business) site.business = { ...site.business, ...s.business };
    project.writeJson(project.siteJsonPath, site);
    changed.push("site.json");
  }
  let legalNote = "";
  for (const pe of edit.pages || []) {
    const file = project.pageFile(pe.id);
    if (!fs.existsSync(file)) continue;
    const page = project.readJson(file);
    if (page.legal && !asksLegal && !mentionsPage(opts.instruction, page)) {
      legalNote = ` (legal page ${page.path} was left unchanged: legal texts are exact copies; ask explicitly to edit them)`;
      continue;
    }
    for (const k of ["title", "description"] as const) if (pe[k] !== undefined) page[k] = pe[k];
    if (pe.sections !== undefined) page.sections = sanitizeSpec(pe.sections, rw);
    if (pe.html !== undefined) page.html = cleanHtml(pe.html, rw);
    if (pe.pageCss !== undefined) page.pageCss = scopeCss(sanitizeCss(pe.pageCss), pe.id);
    project.writeJson(file, page);
    changed.push(`pages/${pe.id}.json`);
  }
  if (changed.length) await saveVersion(project, `Edit: ${edit.summary}`.slice(0, 200));
  return { summary: edit.summary + contrastNote + legalNote, changed };
}

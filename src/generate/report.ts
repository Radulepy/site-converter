import fs from "node:fs";
import path from "node:path";
import type { CapturedSite } from "../capture/types.js";
import type { Project } from "../core/project.js";
import { escapeHtml } from "./content.js";
import type { GenerateResult } from "./pipeline.js";

/** Writes report.html (opened from the CLI) and report.json. Returns the HTML path. */
export function writeReport(project: Project, site: CapturedSite, res: GenerateResult): string {
  const forms = project.pages().some((p) => JSON.stringify(p.sections || []).includes('"type":"contact"'));
  const siteJson = project.site<any>();
  const formsConnected = !!siteJson.forms?.endpoint;
  const visual = res.pages.filter((p) => p.mode !== "content");
  const avg = (k: "desktop" | "mobile") => {
    const v = visual.map((p) => p[k]).filter((x): x is number => typeof x === "number");
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  };
  const rel = (f: string) => path.relative(project.work, f).split(path.sep).join("/");
  const shot = (id: string, kind: string, folder: "shots" | "shots-new") => {
    const f = path.join(project.work, folder, `${id}.${kind}.jpg`);
    return fs.existsSync(f) ? rel(f) : null;
  };
  const rows = res.pages
    .map(
      (p) =>
        `<tr><td><code>${escapeHtml(p.path)}</code></td><td>${p.mode}</td><td>${p.desktop ?? "–"}${p.desktop != null ? "%" : ""}</td><td>${p.mobile ?? "–"}${p.mobile != null ? "%" : ""}</td><td>${p.contentKept ?? "–"}${p.contentKept != null ? "%" : ""}</td><td>${p.rounds}</td><td>${p.notes.map(escapeHtml).join("<br>")}</td></tr>`,
    )
    .join("");
  const compares = visual
    .map((p) => {
      const a = shot(p.id, "desktop", "shots"),
        b = shot(p.id, "desktop", "shots-new");
      return a && b
        ? `<h3>${escapeHtml(p.path)} · desktop match ${p.desktop ?? "?"}%</h3><div class="pair"><figure><img src="${a}" loading="lazy"><figcaption>Original</figcaption></figure><figure><img src="${b}" loading="lazy"><figcaption>New</figcaption></figure></div>`
        : "";
    })
    .join("");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conversion report</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:0;color:#1c1917;background:#fafaf9}main{max-width:1200px;margin:auto;padding:2rem}h1{margin:.2rem 0}table{border-collapse:collapse;width:100%;background:#fff}td,th{border-bottom:1px solid #e7e5e4;padding:.5rem;text-align:left;vertical-align:top;font-size:.9rem}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:1rem;margin:1.5rem 0}.card{background:#fff;border:1px solid #e7e5e4;border-radius:10px;padding:1rem}.card b{display:block;font-size:1.6rem}
.warn{background:#fffbeb;border:1px solid #fcd34d;border-radius:10px;padding:1rem;margin:1rem 0}.pair{display:grid;grid-template-columns:1fr 1fr;gap:1rem}.pair img{width:100%;border:1px solid #e7e5e4;border-radius:8px}figure{margin:0}figcaption{color:#78716c;font-size:.85rem}</style></head>
<body><main><p style="color:#78716c">Conversion report</p><h1>${escapeHtml(siteJson.name || site.name)}</h1><p>Source: <a href="${escapeHtml(site.url)}">${escapeHtml(site.url)}</a> · platform: ${escapeHtml(site.platform.name)}${site.platform.pageBuilder ? " / " + escapeHtml(site.platform.pageBuilder) : ""}</p>
<div class="cards"><div class="card">Pages<b>${res.pages.length}</b></div><div class="card">Visual match (desktop)<b>${avg("desktop") ?? "–"}${avg("desktop") != null ? "%" : ""}</b></div><div class="card">Visual match (mobile)<b>${avg("mobile") ?? "–"}${avg("mobile") != null ? "%" : ""}</b></div><div class="card">AI cost<b>$${res.costUsd.toFixed(2)}</b><small>${res.tokens.input.toLocaleString()} in / ${res.tokens.output.toLocaleString()} out tokens</small></div></div>
${forms && !formsConnected ? `<div class="warn"><b>Contact form not connected yet.</b> The form looks like the original, but messages are not sent anywhere until you set <code>forms.endpoint</code> in <code>src/data/site.json</code> (e.g. Resend, your own backend or a form service). Visitors see a "not connected" note instead of losing their message.</div>` : ""}
${res.warnings.length ? `<div class="warn"><b>Warnings</b><ul>${res.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul></div>` : ""}
${site.skipped.length ? `<details><summary>${site.skipped.length} skipped items</summary><ul>${site.skipped.map((s) => `<li><code>${escapeHtml(s.url)}</code>: ${escapeHtml(s.reason)}</li>`).join("")}</ul></details>` : ""}
<h2>Pages</h2><table><tr><th>Path</th><th>Built with</th><th>Desktop</th><th>Mobile</th><th>Content kept</th><th>AI fix rounds</th><th>Notes</th></tr>${rows}</table>
<h2>Side by side</h2>${compares || "<p>No screenshots.</p>"}
<p style="color:#78716c;margin-top:3rem">Visual match is an automatic screenshot comparison (100% = identical). "Content kept" = share of the original headings and paragraphs found on the new page.</p>
</main></body></html>`;
  const file = path.join(project.work, "report.html");
  fs.writeFileSync(file, html);
  fs.writeFileSync(path.join(project.work, "report.json"), JSON.stringify({ ...res, preview: undefined }, null, 2));
  return file;
}

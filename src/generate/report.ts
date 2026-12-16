import fs from "node:fs";
import path from "node:path";
import type { CapturedSite } from "../capture/types.js";
import { formatBytes } from "../capture/weight.js";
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
  // ---- knowledge tree: pages, how they link, depth
  const g = res.graph;
  const nodeOf = new Map((g?.nodes ?? []).map((n) => [n.path, n]));
  const badge = (status?: string) =>
    status === "captured"
      ? ""
      : status === "imported"
        ? ' <span class="tag">imported</span>'
        : status === "failed"
          ? ' <span class="tag bad">error</span>'
          : status
            ? ' <span class="tag">not captured</span>'
            : "";
  const treeHtml = (t: NonNullable<GenerateResult["graph"]>["tree"]): string => {
    const n = nodeOf.get(t.path);
    const label = `<code>${escapeHtml(t.path === "/" ? "/" : `${t.segment}/`)}</code> ${escapeHtml(t.title || "")}${badge(t.status)}${
      n
        ? ` <span class="meta">${n.depth === null ? "no links lead here" : `${n.depth} click${n.depth === 1 ? "" : "s"}`} · ${n.inbound} in · ${n.outbound} out${n.inNav ? " · menu" : ""}${n.inFooter ? " · footer" : ""}${n.legal ? " · legal" : ""}</span>`
        : ""
    }`;
    return t.children.length
      ? `<details open><summary>${label}</summary><ul>${t.children.map((c) => `<li>${treeHtml(c)}</li>`).join("")}</ul></details>`
      : label;
  };
  const lp = res.links;
  const structure = g
    ? `<h2>Site structure (knowledge tree)</h2>
<div class="cards"><div class="card">Pages<b>${g.stats.pages}</b><small>${g.stats.captured} with screenshots</small></div><div class="card">Links between pages<b>${g.stats.links}</b></div><div class="card">Deepest page<b>${g.stats.maxDepth}</b><small>clicks from the homepage</small></div><div class="card">Links kept on the new site<b>${lp?.checked ? `${Math.round((lp.kept / lp.checked) * 100)}%` : "–"}</b><small>${lp ? `${lp.kept} of ${lp.checked}` : ""}</small></div></div>
${g.onePage ? `<p>One-page site: the menu points to ${g.anchors.length} sections (${g.anchors.map((a) => `<code>#${escapeHtml(a.id)}</code>${a.label ? ` ${escapeHtml(a.label)}` : ""}`).join(", ")}).</p>` : ""}
<div class="tree">${treeHtml(g.tree)}</div>
${
  lp?.missing.length
    ? `<details open><summary>Links the new site doesn't have yet (${lp.missing.length})</summary><ul>${lp.missing
        .slice(0, 40)
        .map(
          (m) =>
            `<li>${escapeHtml(m.area)} link "${escapeHtml(m.text)}" → <code>${escapeHtml(m.to)}</code> on ${m.pages.length} page(s): ${m.pages
              .slice(0, 5)
              .map((x) => `<code>${escapeHtml(x)}</code>`)
              .join(", ")}</li>`,
        )
        .join("")}</ul><p>Ask the AI in the review step, e.g. "add a link to ${escapeHtml(lp.missing[0].to)} in the footer".</p></details>`
    : ""
}
${
  g.orphans.length
    ? `<details><summary>${g.orphans.length} pages no link leads to (found in the sitemap or WordPress)</summary><ul>${g.orphans
        .slice(0, 50)
        .map((o) => `<li><code>${escapeHtml(o)}</code></li>`)
        .join("")}</ul></details>`
    : ""
}
${
  g.deep.length
    ? `<details><summary>${g.deep.length} pages more than 3 clicks from the homepage</summary><ul>${g.deep
        .slice(0, 50)
        .map((o) => `<li><code>${escapeHtml(o)}</code></li>`)
        .join("")}</ul></details>`
    : ""
}
${
  g.redirects.length
    ? `<details><summary>${g.redirects.length} redirects on the original server (kept in _redirects / vercel.json)</summary><ul>${g.redirects
        .slice(0, 50)
        .map((r) => `<li><code>${escapeHtml(r.from)}</code> → <code>${escapeHtml(r.to)}</code></li>`)
        .join("")}</ul></details>`
    : ""
}
${
  g.external.length
    ? `<details><summary>Links to ${g.external.length} other websites</summary><ul>${g.external
        .slice(0, 30)
        .map((e) => `<li>${escapeHtml(e.host)} (${e.links})</li>`)
        .join("")}</ul></details>`
    : ""
}
<p class="meta">Full data: <code>.site-converter/site-graph.json</code></p>`
    : "";

  // ---- legal texts, word for word
  const lc = res.legal;
  const legalHtml = lc
    ? `<h2>Legal texts</h2>${
        lc.pages.length || lc.footer.lines
          ? `<table><tr><th>Page</th><th>Type</th><th>Sentences on the new site</th></tr>${lc.pages
              .map(
                (x) =>
                  `<tr><td><code>${escapeHtml(x.path)}</code> ${escapeHtml(x.title)}</td><td>${escapeHtml(x.type)}</td><td>${x.kept === x.sentences ? `✓ all ${x.sentences}, word for word` : `✗ ${x.kept} of ${x.sentences}<br><small>missing: ${x.missing.map(escapeHtml).join(" · ")}</small>`}</td></tr>`,
              )
              .join(
                "",
              )}${lc.footer.lines ? `<tr><td>Footer</td><td>legal lines</td><td>${lc.footer.missing.length ? `✗ ${lc.footer.kept} of ${lc.footer.lines}` : `✓ all ${lc.footer.lines}, word for word`}</td></tr>` : ""}</table>
<p class="meta">Exact copies: <code>.site-converter/legal.json</code> and <code>.site-converter/legal/*.txt</code>. Legal pages are never redesigned or rewritten by the AI, and chat edits leave them alone unless you ask explicitly.</p>`
          : "<p>No legal pages or legal footer lines were found.</p>"
      }${lc.notes.length ? `<div class="warn"><b>For your lawyer</b> (nothing was changed)<ul>${lc.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join("")}</ul></div>` : ""}`
    : "";

  // ---- responsive: new site at 320/390/768/1024, and the original's mobile view
  const rs = res.responsive;
  const resp = rs
    ? `<h2>Mobile and tablet</h2>
<table><tr><th>Check (guideline)</th><th>Original (390 px)</th><th>New site (${rs.widths.join(" / ")} px)</th></tr>
<tr><td>Fits the screen, no sideways scrolling (WCAG 1.4.10 Reflow, 320 px)</td><td>${rs.original.overflow.length ? `✗ ${rs.original.overflow.length} of ${rs.original.pages} pages` : rs.original.pages ? "✓" : "–"}</td><td>${rs.overflow320.length ? `✗ ${rs.overflow320.length} of ${rs.pagesChecked} pages: ${rs.overflow320.slice(0, 5).map(escapeHtml).join(", ")}` : `✓ ${rs.pagesChecked} pages`}</td></tr>
<tr><td>Buttons and links big enough to tap, 24×24 px (WCAG 2.5.8)</td><td>${rs.original.smallTargets ? `✗ ${rs.original.smallTargets} small targets` : rs.original.pages ? "✓" : "–"}</td><td>${
        rs.smallTargets.length
          ? `✗ ${rs.smallTargets.reduce((a, b) => a + b.count, 0)} on ${rs.smallTargets.length} pages<br><small>${rs.smallTargets
              .slice(0, 3)
              .flatMap((x) => x.examples)
              .map(escapeHtml)
              .join(" · ")}</small>`
          : "✓"
      }</td></tr>
<tr><td>Same content on mobile as on desktop (Google mobile-first indexing)</td><td>${rs.original.hiddenOnMobile.length ? `✗ text hidden on mobile on ${rs.original.hiddenOnMobile.length} pages` : rs.original.pages ? "✓" : "–"}</td><td>✓ same HTML on every screen size</td></tr>
<tr><td>Viewport set up for phones, zoom allowed</td><td>${rs.original.viewportProblems.length ? `✗ ${rs.original.viewportProblems.map(escapeHtml).join(", ")}` : rs.original.pages ? "✓" : "–"}</td><td>${rs.viewportProblems.length ? `✗ ${rs.viewportProblems.map(escapeHtml).join(", ")}` : "✓"}</td></tr>
<tr><td>Readable text size (most text 12 px or more; advisory)</td><td>${rs.original.smallTextPages ? `! ${rs.original.smallTextPages} pages` : rs.original.pages ? "✓" : "–"}</td><td>${rs.smallText.length ? `! ${rs.smallText.length} pages` : "✓"}</td></tr></table>`
    : "";

  // ---- every page: original and new screenshots side by side
  const gallery = res.pages
    .filter((p) => p.desktop != null)
    .map((p) => {
      const a = shot(p.id, "desktop", "shots"),
        b = shot(p.id, "desktop", "shots-new");
      return a && b
        ? `<figure class="thumb"><div class="pair"><img src="${a}" loading="lazy" alt="original"><img src="${b}" loading="lazy" alt="new"></div><figcaption><code>${escapeHtml(p.path)}</code> · ${p.desktop}% / ${p.mobile ?? "–"}%</figcaption></figure>`
        : "";
    })
    .join("");

  // speed & privacy: original vs new page weight (desktop, transferred bytes)
  const weighed = visual.filter((p) => p.weightBefore?.bytes && p.weightAfter);
  const home = weighed.find((p) => p.path === "/") ?? weighed[0];
  const cut = home ? Math.round((1 - home.weightAfter!.bytes / home.weightBefore!.bytes) * 100) : null;
  const weightRows = weighed
    .map(
      (p) =>
        `<tr><td><code>${escapeHtml(p.path)}</code></td><td>${formatBytes(p.weightBefore!.bytes)} → <b>${formatBytes(p.weightAfter!.bytes)}</b></td><td>${p.weightBefore!.requests} → <b>${p.weightAfter!.requests}</b></td><td>${p.weightBefore!.thirdParties.length} → <b>${p.weightAfter!.thirdParties.length}</b>${p.weightBefore!.thirdParties.length ? `<br><small>${p.weightBefore!.thirdParties.slice(0, 12).map(escapeHtml).join(", ")}</small>` : ""}</td></tr>`,
    )
    .join("");
  const img = res.images;
  const speed = weighed.length
    ? `<h2>Speed &amp; privacy</h2><table><tr><th>Page</th><th>Downloaded (original → new)</th><th>Requests</th><th>Other companies contacted</th></tr>${weightRows}</table>
<p>${img?.files ? `Images: ${img.optimized} of ${img.files} optimized (${formatBytes(img.bytesBefore)} → ${formatBytes(img.bytesAfter)}), camera/GPS data removed. ` : ""}${res.redirects ? `${res.redirects} old addresses (images, feed) redirect to the new ones on Netlify, Cloudflare Pages and Vercel. ` : ""}Maps and videos load only after a click (GDPR).</p>`
    : "";
  const audit = res.audit;
  const seo = audit
    ? `<h2>SEO checks</h2><p>${audit.pages} pages checked: ${audit.issues.filter((i) => i.level === "error").length} errors, ${audit.issues.filter((i) => i.level === "warn").length} warnings, ${audit.brokenLinks.length} broken internal links.</p>
${audit.issues.length ? `<table><tr><th>Page</th><th>Issue</th></tr>${audit.issues.map((i) => `<tr><td><code>${escapeHtml(i.page)}</code></td><td>${i.level === "error" ? "✗" : "!"} ${escapeHtml(i.message)}</td></tr>`).join("")}</table>` : ""}
${audit.brokenLinks.length ? `<details open><summary>Broken internal links (pages that were not migrated)</summary><ul>${audit.brokenLinks.map((b) => `<li><code>${escapeHtml(b.href)}</code> linked from ${b.from.map((x) => `<code>${escapeHtml(x)}</code>`).join(", ")}</li>`).join("")}</ul><p>Fix: raise the page limit and convert again, ask the AI to change the link, or remove it.</p></details>` : ""}`
    : "";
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
.warn{background:#fffbeb;border:1px solid #fcd34d;border-radius:10px;padding:1rem;margin:1rem 0}.pair{display:grid;grid-template-columns:1fr 1fr;gap:1rem}.pair img{width:100%;border:1px solid #e7e5e4;border-radius:8px}figure{margin:0}figcaption{color:#78716c;font-size:.85rem}
.tree ul{list-style:none;margin:.2rem 0 .2rem 1.1rem;padding-left:.8rem;border-left:1px solid #e7e5e4}.tree summary{cursor:pointer}.tree li{margin:.15rem 0}.meta{color:#78716c;font-size:.8rem}.tag{font-size:.7rem;background:#f5f5f4;border:1px solid #e7e5e4;border-radius:4px;padding:0 .3rem}.tag.bad{background:#fef2f2;border-color:#fecaca}
.gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:1rem}.thumb .pair{grid-template-columns:1fr 1fr;gap:.3rem}.thumb img{height:180px;object-fit:cover;object-position:top}</style></head>
<body><main><p style="color:#78716c">Conversion report</p><h1>${escapeHtml(siteJson.name || site.name)}</h1><p>Source: <a href="${escapeHtml(site.url)}">${escapeHtml(site.url)}</a> · platform: ${escapeHtml(site.platform.name)}${site.platform.pageBuilder ? " / " + escapeHtml(site.platform.pageBuilder) : ""}</p>
<div class="cards"><div class="card">Pages<b>${res.pages.length}</b></div><div class="card">Visual match (desktop)<b>${avg("desktop") ?? "–"}${avg("desktop") != null ? "%" : ""}</b></div><div class="card">Visual match (mobile)<b>${avg("mobile") ?? "–"}${avg("mobile") != null ? "%" : ""}</b></div>${cut != null ? `<div class="card">Homepage download size<b>${cut >= 0 ? "−" : "+"}${Math.abs(cut)}%</b><small>${formatBytes(home!.weightBefore!.bytes)} → ${formatBytes(home!.weightAfter!.bytes)}</small></div>` : ""}<div class="card">AI cost<b>$${res.costUsd.toFixed(2)}</b><small>${res.tokens.input.toLocaleString()} in / ${res.tokens.output.toLocaleString()} out tokens${res.totalCostUsd > res.costUsd + 0.005 ? ` · $${res.totalCostUsd.toFixed(2)} for all runs` : ""}</small></div></div>
${forms && !formsConnected ? `<div class="warn"><b>Contact form not connected yet.</b> The form looks like the original, but messages are not sent anywhere until you set <code>forms.endpoint</code> in <code>src/data/site.json</code> (e.g. Resend, your own backend or a form service). Visitors see a "not connected" note instead of losing their message.</div>` : ""}
${res.warnings.length ? `<div class="warn"><b>Warnings</b><ul>${res.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul></div>` : ""}
${site.skipped.length ? `<details><summary>${site.skipped.length} skipped items</summary><ul>${site.skipped.map((s) => `<li><code>${escapeHtml(s.url)}</code>: ${escapeHtml(s.reason)}</li>`).join("")}</ul></details>` : ""}
<h2>Pages</h2><table><tr><th>Path</th><th>Built with</th><th>Desktop</th><th>Mobile</th><th>Content kept</th><th>AI fix rounds</th><th>Notes</th></tr>${rows}</table>
${speed}
${seo}
${structure}
${legalHtml}
${resp}
<h2>Side by side</h2>${compares || "<p>No screenshots.</p>"}
${gallery ? `<h2>Every page (original | new · desktop / mobile match)</h2><div class="gallery">${gallery}</div>` : ""}
<p style="color:#78716c;margin-top:3rem">Visual match is an automatic screenshot comparison (100% = identical). "Content kept" = share of the original headings and paragraphs found on the new page.</p>
</main></body></html>`;
  const file = path.join(project.work, "report.html");
  fs.writeFileSync(file, html);
  fs.writeFileSync(path.join(project.work, "report.json"), JSON.stringify({ ...res, preview: undefined }, null, 2));
  return file;
}

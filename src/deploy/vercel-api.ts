import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Project } from "../core/project.js";
import { listFiles } from "./zip.js";

const API = "https://api.vercel.com";

/** Upload the built dist/ folder straight to Vercel (no build on Vercel's side). */
export async function deployVercel(opts: { project: Project; token: string; name: string; teamId?: string; onStatus?: (m: string) => void }) {
  const { project, token } = opts;
  const log = opts.onStatus || (() => {});
  const q = opts.teamId ? `?teamId=${encodeURIComponent(opts.teamId)}` : "";
  const files = listFiles(project.distDir);
  const manifest: { file: string; sha: string; size: number }[] = [];
  let done = 0;
  for (const f of files) {
    const buf = fs.readFileSync(f);
    const sha = crypto.createHash("sha1").update(buf).digest("hex");
    const r = await fetch(`${API}/v2/files${q}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream", "x-vercel-digest": sha, "Content-Length": String(buf.length) },
      body: buf,
    });
    if (r.status >= 300) {
      const t = await r.text();
      throw new Error(
        r.status === 403 || r.status === 401
          ? "Vercel token rejected. Create one at https://vercel.com/account/tokens"
          : `Upload failed (${r.status}): ${t.slice(0, 200)}`,
      );
    } else await r.text();
    manifest.push({ file: path.relative(project.distDir, f).split(path.sep).join("/"), sha, size: buf.length });
    if (++done % 10 === 0 || done === files.length) log(`Uploading ${done}/${files.length} files…`);
  }
  log("Creating deployment…");
  const r = await fetch(`${API}/v13/deployments${q}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: opts.name,
      files: manifest,
      target: "production",
      projectSettings: { framework: null, buildCommand: null, outputDirectory: null, installCommand: null },
    }),
  });
  const data: any = await r.json().catch(() => ({}));
  if (r.status >= 300) throw new Error(`Vercel deployment failed: ${data?.error?.message || r.status}`);
  const url = `https://${opts.name}.vercel.app`;
  return { deploymentUrl: `https://${data.url}`, siteUrl: url, inspectUrl: data.inspectorUrl as string | undefined };
}

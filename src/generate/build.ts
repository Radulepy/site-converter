import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import zlib from "node:zlib";
import type { Project } from "../core/project.js";
import { siteNpm as npm } from "../core/toolchain.js";

let installPromise: Promise<{ ok: boolean; output: string }> | null = null;

/** Start `npm install` for the generated site in the background (returns immediately). */
export function installInBackground(project: Project): Promise<{ ok: boolean; output: string }> {
  if (installPromise) return installPromise;
  const marker = path.join(project.dir, "node_modules", "astro", "package.json");
  if (fs.existsSync(marker)) {
    installPromise = Promise.resolve({ ok: true, output: "already installed" });
    return installPromise;
  }
  installPromise = npm(["install", "--no-audit", "--no-fund", "--loglevel=error"], project.dir, undefined, 900_000).then((r) => ({
    ok: r.code === 0,
    output: r.output,
  }));
  return installPromise;
}

export async function buildSite(project: Project, onLine?: (l: string) => void): Promise<{ ok: boolean; output: string }> {
  const inst = await installInBackground(project);
  if (!inst.ok) return { ok: false, output: "npm install failed:\n" + inst.output.slice(-3000) };
  const r = await npm(["run", "build", "--silent"], project.dir, onLine, 900_000);
  return { ok: r.code === 0 && fs.existsSync(path.join(project.distDir, "index.html")), output: r.output };
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
};

export interface PreviewServer {
  url: string;
  port: number;
  reload(): void;
  close(): Promise<void>;
}

async function freePort(start = 4321): Promise<number> {
  for (let p = start; p < start + 50; p++) {
    const ok = await new Promise<boolean>((res) => {
      const s = net
        .createServer()
        .once("error", () => res(false))
        .once("listening", () => s.close(() => res(true)));
      s.listen(p, "127.0.0.1");
    });
    if (ok) return p;
  }
  throw new Error("No free port for the preview server");
}

/** Static server for dist/ with live reload (pages refresh automatically after an edit). */
const COMPRESSIBLE = new Set([".html", ".css", ".js", ".mjs", ".json", ".svg", ".xml", ".txt"]);

export async function startPreview(project: Project, opts: { liveReload?: boolean } = {}): Promise<PreviewServer> {
  const clients = new Set<http.ServerResponse>();
  const RELOAD = `<script>(()=>{try{const e=new EventSource("/__reload");e.onmessage=()=>location.reload();}catch{}})();</script>`;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname === "/__reload") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
      res.write(": ok\n\n");
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    let p: string;
    try {
      p = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400).end("Bad request");
      return;
    }
    let file = path.join(project.distDir, p);
    const rel = path.relative(project.distDir, file);
    // "dist-secret/…" would pass a startsWith check; path.relative catches every escape
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      res.writeHead(403).end();
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    else if (!fs.existsSync(file) && fs.existsSync(file + ".html")) file += ".html";
    let status = 200;
    if (!fs.existsSync(file)) {
      status = 404;
      file = path.join(project.distDir, "404.html");
    }
    if (!fs.existsSync(file)) {
      res.writeHead(404).end("Not found");
      return;
    }
    const ext = path.extname(file).toLowerCase();
    let body: Buffer | string = fs.readFileSync(file);
    if (ext === ".html" && opts.liveReload !== false) body = body.toString().replace("</body>", RELOAD + "</body>");
    const headers: Record<string, string> = { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": "no-store" };
    // compress text like every real host does, so measured page weights are realistic
    if (COMPRESSIBLE.has(ext) && /\bgzip\b/.test(String(req.headers["accept-encoding"] || ""))) {
      body = zlib.gzipSync(body);
      headers["Content-Encoding"] = "gzip";
    }
    res.writeHead(status, headers);
    res.end(body);
  });
  const port = await freePort();
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", () => r()));
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    reload: () => clients.forEach((c) => c.write("data: reload\n\n")),
    close: () =>
      new Promise((r) => {
        clients.forEach((c) => c.end());
        server.close(() => r());
      }),
  };
}

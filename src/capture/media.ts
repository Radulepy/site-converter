import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { sanitizeSvg } from "../core/safety.js";
import { fetchWithTimeout } from "./net.js";

const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/svg+xml": ".svg",
  "image/avif": ".avif",
  "font/woff2": ".woff2",
  "font/woff": ".woff",
  "application/font-woff": ".woff",
  "font/ttf": ".ttf",
  "image/x-icon": ".ico",
  "image/vnd.microsoft.icon": ".ico",
};

/** Downloads assets into <publicDir>/<sub>/ and returns original URL → public path. Failures are reported, never thrown. */
export async function downloadAssets(urls: string[], publicDir: string, sub: "media" | "fonts", onProgress?: (done: number, total: number) => void) {
  const map: Record<string, string> = {};
  const failed: { url: string; reason: string }[] = [];
  const unique = [...new Set(urls.filter((u) => u && /^https?:\/\//.test(u)))];
  const dir = path.join(publicDir, sub);
  fs.mkdirSync(dir, { recursive: true });
  let done = 0;
  const worker = async (queue: string[]) => {
    while (queue.length) {
      const url = queue.shift()!;
      try {
        const r = await fetchWithTimeout(url, {}, 30_000, 25 * 1024 * 1024);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const buf = r.body;
        const u = new URL(url);
        let base =
          decodeURIComponent(path.basename(u.pathname))
            .replace(/[^a-zA-Z0-9._-]+/g, "-")
            .replace(/^-+/, "")
            .slice(-60) || "file";
        if (!path.extname(base)) base += EXT_BY_TYPE[(r.headers.get("content-type") || "").split(";")[0]] || "";
        const hash = crypto.createHash("sha1").update(url).digest("hex").slice(0, 8);
        const name = `${hash}-${base}`;
        // SVGs can carry scripts: clean them before they become part of the new site
        const data = /\.svg$/i.test(name) || (r.headers.get("content-type") || "").includes("svg") ? Buffer.from(sanitizeSvg(buf.toString("utf8"))) : buf;
        fs.writeFileSync(path.join(dir, name), data);
        map[url] = `/${sub}/${name}`;
      } catch (e: any) {
        failed.push({ url, reason: String(e?.message || e) });
      }
      onProgress?.(++done, unique.length);
    }
  };
  const queue = [...unique];
  await Promise.all(Array.from({ length: 6 }, () => worker(queue)));
  return { map, failed };
}

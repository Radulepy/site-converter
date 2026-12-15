import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { Project } from "../core/project.js";

export interface OptimizeResult {
  files: number;
  optimized: number;
  bytesBefore: number;
  bytesAfter: number;
}

/** Wider than this is never shown on a website (2x of a 960px column covers retina screens). */
const MAX_WIDTH = 1920;

/**
 * Shrink oversized images in public/media, in place (same names, so every reference stays valid):
 * resize to at most 1920px wide, re-encode (JPEG quality 80 with mozjpeg, lossless PNG, WebP 80),
 * apply the EXIF rotation and strip metadata (camera, GPS location).
 * Uses `sharp` from the generated project (installed with Astro); skipped when it isn't available.
 * A manifest remembers results so re-runs never re-encode an already optimized image.
 */
export async function optimizeImages(project: Project, log: (m: string) => void = () => {}): Promise<OptimizeResult | null> {
  let sharp: any;
  try {
    sharp = createRequire(path.join(project.dir, "package.json"))("sharp");
  } catch {
    return null;
  }
  const dir = path.join(project.publicDir, "media");
  if (!fs.existsSync(dir)) return { files: 0, optimized: 0, bytesBefore: 0, bytesAfter: 0 };
  const manifestPath = path.join(project.work, "optimized.json");
  let manifest: Record<string, number> = {};
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch {
    manifest = {};
  }

  const files = fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
  const res: OptimizeResult = { files: files.length, optimized: 0, bytesBefore: 0, bytesAfter: 0 };
  let i = 0;
  for (const f of files) {
    const file = path.join(dir, f);
    const buf = fs.readFileSync(file);
    res.bytesBefore += buf.length;
    if (++i % 10 === 0) log(`Optimizing images ${i}/${files.length}…`);
    if (manifest[f] === buf.length) {
      res.bytesAfter += buf.length;
      continue;
    }
    try {
      const img = sharp(buf, { failOn: "none" }).rotate();
      const meta = await sharp(buf, { failOn: "none" }).metadata();
      if ((meta.pages ?? 1) > 1) {
        res.bytesAfter += buf.length; // animated: leave as is
        continue;
      }
      if ((meta.width ?? 0) > MAX_WIDTH) img.resize({ width: MAX_WIDTH, withoutEnlargement: true });
      const ext = f.toLowerCase().split(".").pop();
      const out: Buffer =
        ext === "png"
          ? await img.png({ compressionLevel: 9, effort: 8 }).toBuffer()
          : ext === "webp"
            ? await img.webp({ quality: 80 }).toBuffer()
            : await img.jpeg({ quality: 80, mozjpeg: true }).toBuffer();
      const keep = out.length < buf.length * 0.97 ? out : buf;
      if (keep === out) {
        fs.writeFileSync(file, out);
        res.optimized++;
      }
      manifest[f] = keep.length;
      res.bytesAfter += keep.length;
    } catch {
      res.bytesAfter += buf.length; // unreadable image: keep the original
    }
  }
  fs.mkdirSync(project.work, { recursive: true });
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  return res;
}

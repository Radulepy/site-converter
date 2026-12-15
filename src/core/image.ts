import { PNG } from "pngjs";

/** Downscale a PNG to `width` px with box averaging. Returns a small PNG buffer. */
export function downscalePng(buf: Buffer, width: number): Buffer {
  const src = PNG.sync.read(buf);
  const scale = width / src.width;
  const h = Math.max(1, Math.round(src.height * scale));
  const dst = new PNG({ width, height: h });
  const fx = src.width / width,
    fy = src.height / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * fy),
      y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor(x * fx),
        x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
      let r = 0,
        g = 0,
        b = 0,
        n = 0;
      for (let yy = y0; yy < y1; yy += 1)
        for (let xx = x0; xx < x1; xx += 1) {
          const i = (yy * src.width + xx) << 2;
          r += src.data[i];
          g += src.data[i + 1];
          b += src.data[i + 2];
          n++;
        }
      const o = (y * width + x) << 2;
      dst.data[o] = r / n;
      dst.data[o + 1] = g / n;
      dst.data[o + 2] = b / n;
      dst.data[o + 3] = 255;
    }
  }
  return PNG.sync.write(dst);
}

/**
 * Visual similarity 0..100 between two small PNG thumbnails of the same width.
 * Compares the overlapping height pixel by pixel and penalises different page heights.
 */
export function similarity(aBuf: Buffer, bBuf: Buffer): { score: number; heightRatio: number } {
  const a = PNG.sync.read(aBuf),
    b = PNG.sync.read(bBuf);
  const w = Math.min(a.width, b.width);
  const hA = a.height,
    hB = b.height;
  // resample both to the same height so sections line up proportionally
  const H = Math.min(hA, hB, 2000);
  let diff = 0,
    n = 0;
  for (let y = 0; y < H; y++) {
    const ya = Math.floor((y / H) * hA),
      yb = Math.floor((y / H) * hB);
    for (let x = 0; x < w; x++) {
      const ia = (ya * a.width + x) << 2,
        ib = (yb * b.width + x) << 2;
      diff += (Math.abs(a.data[ia] - b.data[ib]) + Math.abs(a.data[ia + 1] - b.data[ib + 1]) + Math.abs(a.data[ia + 2] - b.data[ib + 2])) / 3;
      n++;
    }
  }
  const pixelScore = 1 - diff / (n * 255);
  const heightRatio = Math.min(hA, hB) / Math.max(hA, hB);
  const score = Math.round(100 * (pixelScore * 0.75 + heightRatio * 0.25));
  return { score: Math.max(0, Math.min(100, score)), heightRatio };
}

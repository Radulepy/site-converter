import { captureSite } from "../src/capture/index.js";

const t0 = Date.now();
const site = await captureSite({ url: process.argv[2], workDir: process.argv[3], maxPages: 20, onStatus: (m) => console.log("  ·", m) });
console.log(
  JSON.stringify(
    {
      secs: (Date.now() - t0) / 1000,
      platform: site.platform,
      name: site.name,
      lang: site.lang,
      nav: site.nav,
      pages: site.pages.map((p) => [p.path, p.kind, p.layoutKey, p.extract?.blocks.length ?? "-", p.shots?.desktop ? "shot" : "-"]),
      skipped: site.skipped,
      warnings: site.warnings,
      tokens: site.tokens && { ...site.tokens, fontFaces: site.tokens.fontFaces.length },
    },
    null,
    1,
  ),
);

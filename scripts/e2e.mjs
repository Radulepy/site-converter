#!/usr/bin/env node
/**
 * End-to-end check: converts a site with a chosen provider and asserts the result.
 *   E2E_URL=http://127.0.0.1:8080/ npm run test:e2e            (rules engine, free)
 *   E2E_URL=... E2E_PROVIDER=local npm run test:e2e             (with test/fake-llm.mjs running)
 * Needs a reachable site, Chrome/Edge (or SITE_CONVERTER_BROWSER), and `npm run build` first.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { convertSite, loadConfig } from "../dist/index.js";

const url = process.env.E2E_URL;
if (!url) {
  console.error("Set E2E_URL to a site you control (e.g. a local WordPress).");
  process.exit(2);
}
const out = fs.mkdtempSync(path.join(os.tmpdir(), "sc-e2e-"));
const config = { ...loadConfig(), provider: process.env.E2E_PROVIDER || "mock", maxPages: 12 };
const t0 = Date.now();
const r = await convertSite({ url, outDir: out, config, onEvent: (e) => e.type === "status" || console.log(`[${e.type}]`, e.message ?? "") });
const fail = (m) => {
  console.error("✗", m);
  process.exit(1);
};
if (!r.generate?.ok) fail("build failed");
for (const f of ["dist/index.html", "dist/sitemap-index.xml", "dist/robots.txt", "dist/llms.txt"]) if (!fs.existsSync(path.join(out, f))) fail(`missing ${f}`);
const home = r.generate.pages.find((p) => p.path === "/");
if (!home) fail("no homepage");
if ((home.contentKept ?? 100) < 80) fail(`homepage kept only ${home.contentKept}% of its text`);
if ((home.desktop ?? 0) < 60) fail(`homepage visual match too low: ${home.desktop}%`);
const html = fs.readFileSync(path.join(out, "dist/index.html"), "utf8");
if (!html.includes("application/ld+json")) fail("no structured data");
if (!html.includes("sc-credit")) fail("credit line missing");
console.log(
  `✓ e2e passed in ${Math.round((Date.now() - t0) / 1000)}s: ${r.generate.pages.length} pages, home ${home.desktop}% desktop / ${home.mobile}% mobile → ${out}`,
);

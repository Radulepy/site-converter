#!/usr/bin/env node
// Rebrand the project: npm run rename -- <new-slug> "<New Name>"
import fs from "node:fs";
import path from "node:path";

const [slug, name] = process.argv.slice(2);
if (!slug || !name) {
  console.error('Usage: npm run rename -- <new-slug> "<New Name>"');
  process.exit(1);
}
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const brandFile = path.join(root, "src/brand.ts");
const oldBrand = fs.readFileSync(brandFile, "utf8");
const oldSlug = /slug: "([^"]+)"/.exec(oldBrand)[1];
const oldName = /name: "([^"]+)"/.exec(oldBrand)[1];
const files = [
  "src/brand.ts",
  "package.json",
  "README.md",
  "template/package.json",
  "template/src/data/site.json",
  ".github/workflows/release.yml",
  "scripts/bundle.mjs",
  "docs/ARCHITECTURE.md",
];
for (const f of files) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) continue;
  const before = fs.readFileSync(p, "utf8");
  const after = before
    .split(oldSlug)
    .join(slug)
    .split(oldName)
    .join(name)
    .split(oldSlug.toUpperCase().replace(/-/g, "_"))
    .join(slug.toUpperCase().replace(/-/g, "_"));
  if (after !== before) {
    fs.writeFileSync(p, after);
    console.log("updated", f);
  }
}
console.log(`Renamed ${oldName} (${oldSlug}) -> ${name} (${slug}). Also rename the GitHub repo in its settings.`);

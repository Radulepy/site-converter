#!/usr/bin/env node
/**
 * Rebrand the project: npm run rename -- <new-slug> "<New Name>"
 * Replaces the slug, display name and env prefix (SITE_CONVERTER_*) in every text file of the repo
 * (except history: CHANGELOG.md, package-lock.json), then regenerates the agent instruction files.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [slug, name] = process.argv.slice(2);
if (!slug || !name || !/^[a-z][a-z0-9-]*$/.test(slug)) {
  console.error('Usage: npm run rename -- <new-slug> "<New Name>"   (slug: lowercase letters, digits, dashes)');
  process.exit(1);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const brand = fs.readFileSync(path.join(root, "src/brand.ts"), "utf8");
const oldSlug = /slug: "([^"]+)"/.exec(brand)[1];
const oldName = /name: "([^"]+)"/.exec(brand)[1];
const env = (s) => s.toUpperCase().replace(/-/g, "_");

const TEXT = /\.(ts|mts|mjs|js|json|md|mdc|yml|yaml|astro|txt|html|css|cmd|command|sh|ps1)$/i;
const SKIP_DIR = new Set(["node_modules", "dist", ".git", ".astro", "release", "coverage"]);
const SKIP_FILE = new Set(["CHANGELOG.md", "package-lock.json"]);

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (!SKIP_DIR.has(e.name)) yield* walk(path.join(dir, e.name));
    } else if (TEXT.test(e.name) && !SKIP_FILE.has(e.name)) yield path.join(dir, e.name);
  }
}

let changed = 0;
for (const file of walk(root)) {
  if (file === fileURLToPath(import.meta.url)) continue;
  const before = fs.readFileSync(file, "utf8");
  const after = before.split(oldSlug).join(slug).split(oldName).join(name).split(env(oldSlug)).join(env(slug));
  if (after !== before) {
    fs.writeFileSync(file, after);
    changed++;
    console.log("updated", path.relative(root, file));
  }
}
try {
  execFileSync(process.execPath, [path.join(root, "scripts/sync-agent-files.mjs")], { stdio: "inherit" });
} catch {
  /* reported above */
}
console.log(`\nRenamed ${oldName} (${oldSlug}) → ${name} (${slug}) in ${changed} files.`);
console.log("Also rename the GitHub repository (Settings → General) and update the remote: git remote set-url origin <new url>");

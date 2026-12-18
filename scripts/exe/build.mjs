#!/usr/bin/env node
/**
 * Build "<Name>.exe" for Windows: one file a person can double-click, with nothing to install.
 * It is a Node.js single executable application (https://nodejs.org/api/single-executable-applications.html)
 * that carries the portable bundle (release/<slug>-<version>-win-<arch>/: Node.js + app) as a zip asset.
 *
 * Usage: npm run bundle (on Windows) then node scripts/exe/build.mjs [--release]
 * --release also copies it to release/<slug>-<version>-win-<arch>.exe for GitHub Releases (which turn spaces into dots).
 * Needs Node.js 22 to build. Output: <Name>.exe in the project folder, ready to double-click (not tracked by git: too big).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { zipSync } from "fflate";

if (process.platform !== "win32") {
  console.error("Build the .exe on Windows (the exe is a copy of the Windows node.exe).");
  process.exit(1);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const brand = fs.readFileSync(path.join(root, "src", "brand.ts"), "utf8");
const NAME = /name: "([^"]+)"/.exec(brand)[1];
const SLUG = /slug: "([^"]+)"/.exec(brand)[1];
const arch = process.arch;
const bundleDir = path.join(root, "release", `${pkg.name}-${pkg.version}-win-${arch}`);
const work = path.join(root, "release", "exe-build");
const exe = path.join(root, `${NAME}.exe`);

if (!fs.existsSync(path.join(bundleDir, "app", "dist", "cli.js")) || !fs.existsSync(path.join(bundleDir, "node", "node.exe"))) {
  console.error(`Portable bundle not found at ${bundleDir}. Run: npm run bundle`);
  process.exit(1);
}
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });

// 1) the bundle as one zip (only node/ and app/: the exe replaces the .cmd launchers)
console.log("Packing the bundle…");
const files = {};
const add = (dir, prefix) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    const name = `${prefix}${e.name}`;
    if (e.isDirectory()) add(full, `${name}/`);
    else files[name] = [fs.readFileSync(full), { level: 6 }];
  }
};
add(path.join(bundleDir, "node"), "node/");
add(path.join(bundleDir, "app"), "app/");
const zip = path.join(work, "app.zip");
fs.writeFileSync(zip, zipSync(files));
console.log(`  ${(fs.statSync(zip).size / 1e6).toFixed(0)} MB`);

// 2) the launcher as one CommonJS file (single executables run CommonJS and can only require built-ins)
const launcher = path.join(work, "launcher.cjs");
await build({
  entryPoints: [path.join(root, "scripts", "exe", "launcher.js")],
  outfile: launcher,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["node:sea"],
  define: { NAME: JSON.stringify(NAME), SLUG: JSON.stringify(SLUG), VERSION: JSON.stringify(pkg.version) },
  logLevel: "warning",
});

// 3) the blob Node injects into its own executable
const seaConfig = path.join(work, "sea-config.json");
const blob = path.join(work, "sea-prep.blob");
fs.writeFileSync(
  seaConfig,
  JSON.stringify({ main: launcher, output: blob, disableExperimentalSEAWarning: true, useCodeCache: false, assets: { "app.zip": zip } }, null, 2),
);
execFileSync(process.execPath, ["--experimental-sea-config", seaConfig], { stdio: "inherit" });

// 4) copy this node.exe and inject the blob
try {
  fs.rmSync(exe, { force: true });
} catch {
  console.error(`${exe} is in use. Close ${NAME} and run this again.`);
  process.exit(1);
}
fs.copyFileSync(process.execPath, exe);
const npx = path.join(path.dirname(process.execPath), "npx.cmd");
execFileSync(
  `"${npx}"`,
  ["--yes", "postject@1.0.0-alpha.6", `"${exe}"`, "NODE_SEA_BLOB", `"${blob}"`, "--sentinel-fuse", "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2"],
  { stdio: "inherit", shell: true },
);
console.log(`\nCreated ${exe} (${(fs.statSync(exe).size / 1e6).toFixed(0)} MB)`);
if (process.argv.includes("--release")) {
  const asset = path.join(root, "release", `${pkg.name}-${pkg.version}-win-${arch}.exe`);
  fs.copyFileSync(exe, asset);
  console.log(`Release copy: ${asset}`);
}
console.log("It is not code-signed: Windows SmartScreen will warn on other computers until it is signed.");

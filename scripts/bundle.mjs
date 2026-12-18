#!/usr/bin/env node
import { execSync } from "node:child_process";
/**
 * Build a portable, double-clickable bundle for the current (or given) platform:
 *   release/site-converter-<os>-<arch>/
 *     node/            portable Node.js runtime (includes npm, needed to build sites)
 *     app/             dist/, template/, agents/, production node_modules
 *     Site Converter.cmd | Site Converter.command | site-converter   launchers
 * Then zips it (Windows) or tars it (macOS/Linux).
 *
 * Usage: node scripts/bundle.mjs [--os win|mac|linux] [--arch x64|arm64]
 * Runs in GitHub Actions on each OS (see .github/workflows/release.yml).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const args = Object.fromEntries(
  process.argv
    .slice(2)
    .join(" ")
    .split("--")
    .filter(Boolean)
    .map((a) => a.trim().split(/\s+/)),
);
const os = args.os || { win32: "win", darwin: "mac", linux: "linux" }[process.platform];
const arch = args.arch || process.arch;
const NODE_VERSION = process.env.BUNDLE_NODE_VERSION || "22.23.5";
const name = `${pkg.name}-${pkg.version}-${os}-${arch}`;
const out = path.join(root, "release", name);
const sh = (cmd, cwd = root) => {
  console.log("$", cmd);
  execSync(cmd, { cwd, stdio: "inherit" });
};

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "app"), { recursive: true });

// 1) app files + production dependencies
if (!fs.existsSync(path.join(root, "dist", "cli.js"))) sh("npm run build");
for (const f of ["dist", "template", "agents", "package.json", "package-lock.json", "README.md", "LICENSE"]) {
  const src = path.join(root, f);
  if (fs.existsSync(src))
    fs.cpSync(src, path.join(out, "app", f), { recursive: true, filter: (p) => !/node_modules|[\\/]\.astro|[\\/]dist[\\/].*\.map$/.test(p.slice(src.length)) });
}
sh("npm ci --omit=dev --no-audit --no-fund --ignore-scripts", path.join(out, "app"));

// 2) portable Node.js runtime
const nodeDist = { win: `node-v${NODE_VERSION}-win-${arch}`, mac: `node-v${NODE_VERSION}-darwin-${arch}`, linux: `node-v${NODE_VERSION}-linux-${arch}` }[os];
const ext = os === "win" ? "zip" : "tar.gz";
const url = `https://nodejs.org/dist/v${NODE_VERSION}/${nodeDist}.${ext}`;
const archive = path.join(root, "release", `${nodeDist}.${ext}`);
if (process.env.BUNDLE_NODE_DIR) {
  // offline/testing: copy an existing Node installation instead of downloading
  fs.cpSync(process.env.BUNDLE_NODE_DIR, path.join(out, nodeDist), { recursive: true });
} else if (!fs.existsSync(archive)) {
  console.log("Downloading", url);
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Node download failed: ${r.status} ${url}`);
  fs.writeFileSync(archive, Buffer.from(await r.arrayBuffer()));
}
if (!process.env.BUNDLE_NODE_DIR) sh(`tar -xf "${archive}" -C "${out}"`);
fs.renameSync(path.join(out, nodeDist), path.join(out, "node"));
// keep the runtime small: drop docs and headers
for (const junk of ["include", "share", "CHANGELOG.md", "README.md"]) fs.rmSync(path.join(out, "node", junk), { recursive: true, force: true });

// 3) launchers
if (os === "win") {
  const cmd = `@echo off\r\ntitle ${pkg.name}\r\nset "PATH=%~dp0node;%PATH%"\r\n"%~dp0node\\node.exe" "%~dp0app\\dist\\cli.js" %*\r\nif "%~1"=="" pause\r\n`;
  fs.writeFileSync(path.join(out, "Site Converter.cmd"), cmd);
  fs.writeFileSync(path.join(out, `${pkg.name}.cmd`), cmd.replace(/if "%~1"=="" pause\r\n/, ""));
} else {
  const shLauncher = `#!/bin/sh\nDIR="$(cd "$(dirname "$0")" && pwd)"\nexport PATH="$DIR/node/bin:$PATH"\nexec "$DIR/node/bin/node" "$DIR/app/dist/cli.js" "$@"\n`;
  fs.writeFileSync(path.join(out, pkg.name), shLauncher, { mode: 0o755 });
  if (os === "mac") {
    fs.writeFileSync(path.join(out, "Site Converter.command"), `#!/bin/sh\ncd "$(dirname "$0")"\n./${pkg.name}\n`, { mode: 0o755 });
  }
}
fs.writeFileSync(
  path.join(out, "START HERE.txt"),
  [
    `${pkg.name} ${pkg.version}`,
    "",
    os === "win"
      ? 'Double-click "Site Converter.cmd" to start.'
      : os === "mac"
        ? 'Double-click "Site Converter.command" to start (first time: right-click → Open, because the app is not signed yet).'
        : "Run ./site-converter in a terminal.",
    "",
    "Command line: site-converter convert https://your-site.com",
    "Docs: https://github.com/Radulepy/site-converter",
    "",
  ].join("\n"),
);

// 4) archive
const final = path.join(root, "release", `${name}.${os === "win" ? "zip" : "tar.gz"}`);
fs.rmSync(final, { force: true });
// full path: powershell is not always on PATH (some shells and locked-down PCs)
const powershell = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
if (os === "win") sh(`"${powershell}" -NoProfile -Command "Compress-Archive -Path '${out}\\*' -DestinationPath '${final}'"`);
else sh(`tar -czf "${final}" -C "${path.dirname(out)}" "${name}"`);
console.log("Created", final);

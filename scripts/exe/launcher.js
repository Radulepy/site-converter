/**
 * Runs inside "Site Converter.exe" (a Node.js single executable application, built by scripts/exe/build.mjs).
 * The exe carries the portable bundle (Node.js + the app) as a zip. On first start it unpacks it once into
 * %LOCALAPPDATA%\<Name>\app-<version>, then starts the tool with that Node. Later starts skip straight to the tool.
 * Nothing is installed system-wide and the computer's own Node (if any) is never used or changed.
 *
 * NAME, SLUG and VERSION are filled in at build time (esbuild define) from src/brand.ts and package.json.
 */
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { unzipSync } = require("fflate");

/* global NAME, SLUG, VERSION */
const ENV = SLUG.toUpperCase().replace(/-/g, "_");

function appRoot() {
  if (process.env[`${ENV}_APP_DIR`]) return process.env[`${ENV}_APP_DIR`]; // tests, portable use
  const base = process.env.LOCALAPPDATA || path.join(require("node:os").homedir(), "AppData", "Local");
  return path.join(base, NAME);
}

function waitForEnter(message) {
  if (!process.stdin.isTTY) return Promise.resolve();
  process.stdout.write(message);
  return new Promise((resolve) => {
    process.stdin.resume();
    process.stdin.once("data", () => resolve());
  });
}

/** Unpack the embedded bundle once; a marker file says it finished (an interrupted unpack is redone). */
function ensureUnpacked() {
  const root = appRoot();
  const dir = path.join(root, `app-${VERSION}`);
  const marker = path.join(dir, ".complete");
  if (fs.existsSync(marker)) return dir;

  console.log(`First start: unpacking ${NAME} ${VERSION} (one time, takes a minute)…`);
  const { getAsset } = require("node:sea");
  const files = unzipSync(new Uint8Array(getAsset("app.zip")));
  const tmp = `${dir}.tmp-${process.pid}`;
  fs.rmSync(tmp, { recursive: true, force: true });
  for (const [name, data] of Object.entries(files)) {
    const out = path.join(tmp, name);
    if (path.relative(tmp, out).startsWith("..")) continue; // zip-slip guard
    if (name.endsWith("/")) fs.mkdirSync(out, { recursive: true });
    else {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, data);
    }
  }
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(tmp, dir);
  fs.writeFileSync(marker, `${VERSION}\n`);

  // remove older unpacked versions (only folders this launcher made)
  for (const d of fs.readdirSync(root)) {
    if (/^app-/.test(d) && d !== `app-${VERSION}`) fs.rmSync(path.join(root, d), { recursive: true, force: true });
  }
  console.log("Ready.\n");
  return dir;
}

async function main() {
  const args = process.argv.slice(2);
  let dir;
  try {
    dir = ensureUnpacked();
  } catch (e) {
    console.error(`\n${NAME} could not unpack itself: ${e.message}`);
    console.error("Check that there is free disk space (about 300 MB) and try again.");
    await waitForEnter("\nPress Enter to close.");
    process.exit(1);
  }
  const nodeDir = path.join(dir, "node");
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") || "PATH";
  process.on("SIGINT", () => {}); // Ctrl+C goes to the tool itself; the launcher just waits for it
  const child = spawn(path.join(nodeDir, "node.exe"), [path.join(dir, "app", "dist", "cli.js"), ...args], {
    stdio: "inherit",
    env: { ...process.env, [key]: `${nodeDir};${process.env[key] ?? ""}` },
  });
  child.on("error", async (e) => {
    console.error(`\n${NAME} could not start: ${e.message}`);
    await waitForEnter("\nPress Enter to close.");
    process.exit(1);
  });
  child.on("exit", async (code) => {
    // double-clicked (no arguments): keep the window open so the last message can be read
    if (args.length === 0) await waitForEnter("\nPress Enter to close.");
    process.exit(code ?? 0);
  });
}

main();

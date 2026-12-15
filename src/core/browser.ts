import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { type Browser, chromium } from "playwright-core";

const require = createRequire(import.meta.url);

/** Known locations of Chrome / Edge / Chromium. Edge ships with every Windows 10/11. */
function candidatePaths(): string[] {
  const env = process.env;
  if (process.platform === "win32") {
    const pf = env.PROGRAMFILES || "C:\\Program Files";
    const pf86 = env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)";
    const local = env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return [
      path.join(pf, "Google/Chrome/Application/chrome.exe"),
      path.join(pf86, "Google/Chrome/Application/chrome.exe"),
      path.join(local, "Google/Chrome/Application/chrome.exe"),
      path.join(pf86, "Microsoft/Edge/Application/msedge.exe"),
      path.join(pf, "Microsoft/Edge/Application/msedge.exe"),
    ];
  }
  if (process.platform === "darwin") {
    return [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    ];
  }
  return [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/microsoft-edge",
    "/snap/bin/chromium",
  ];
}

export function findSystemBrowser(): string | undefined {
  if (process.env.SITE_CONVERTER_BROWSER && fs.existsSync(process.env.SITE_CONVERTER_BROWSER)) return process.env.SITE_CONVERTER_BROWSER;
  return candidatePaths().find((p) => fs.existsSync(p));
}

/** Path of a Chromium downloaded by Playwright, if any. */
export function findDownloadedChromium(): string | undefined {
  try {
    const p = chromium.executablePath();
    return p && fs.existsSync(p) ? p : undefined;
  } catch {
    return undefined;
  }
}

export function browserPath(): string | undefined {
  return findSystemBrowser() || findDownloadedChromium();
}

/**
 * Download Playwright's Chromium in the background (only when no Chrome/Edge is installed).
 * Resolves when done; never throws (returns false on failure).
 */
export function installChromiumInBackground(onLine?: (l: string) => void): Promise<boolean> {
  return new Promise((resolve) => {
    let cli: string;
    try {
      cli = path.join(path.dirname(require.resolve("playwright-core/package.json")), "cli.js");
    } catch {
      return resolve(false);
    }
    const child = spawn(process.execPath, [cli, "install", "chromium"], { stdio: ["ignore", "pipe", "pipe"], env: process.env });
    const handle = (d: Buffer) =>
      d
        .toString()
        .split(/\r?\n/)
        .filter(Boolean)
        .forEach((l) => onLine?.(l));
    child.stdout.on("data", handle);
    child.stderr.on("data", handle);
    child.on("close", (code) => resolve(code === 0));
    child.on("error", () => resolve(false));
  });
}

export async function launchBrowser(): Promise<Browser> {
  const exe = browserPath();
  if (!exe) throw new Error("No browser found. Install Google Chrome or Microsoft Edge, or run `site-converter doctor` to download Chromium.");
  return chromium.launch({
    executablePath: exe,
    headless: true,
    args: [
      ...(process.platform === "linux" && process.getuid?.() === 0 ? ["--no-sandbox"] : []),
      "--disable-dev-shm-usage",
      "--hide-scrollbars",
      "--force-color-profile=srgb",
    ],
  });
}

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BRAND } from "../brand.js";
import type { Config } from "./config.js";

/**
 * One dedicated folder for everything the tool produces:
 *   <Documents>/Site Converter/
 *     websites/<site>/   converted websites (editable source, built site, report)
 *     exports/           ZIP exports
 * Override: config `outputDir` (asked in setup) or $SITE_CONVERTER_OUTPUT.
 */

function documentsDir(): string {
  const home = os.homedir();
  const candidates =
    process.platform === "win32"
      ? [process.env.OneDrive && path.join(process.env.OneDrive, "Documents"), path.join(home, "Documents")]
      : [process.env.XDG_DOCUMENTS_DIR, path.join(home, "Documents")];
  return candidates.find((c): c is string => !!c && fs.existsSync(c)) ?? home;
}

export function defaultOutputRoot(): string {
  return path.join(documentsDir(), BRAND.name);
}

export function outputRoot(cfg?: Pick<Config, "outputDir">): string {
  return path.resolve(process.env[`${BRAND.envPrefix}_OUTPUT`] || cfg?.outputDir || defaultOutputRoot());
}

export function websitesDir(cfg?: Pick<Config, "outputDir">): string {
  return path.join(outputRoot(cfg), "websites");
}

export function exportsDir(cfg?: Pick<Config, "outputDir">): string {
  return path.join(outputRoot(cfg), "exports");
}

/** Folder name for a site: the host without www, safe on every OS. */
export function siteFolderName(url: string): string {
  return new URL(url).host.replace(/^www\./, "").replace(/[^a-z0-9.-]/gi, "-");
}

/** Create the folders (and a short README) the first time. */
export function ensureOutputFolders(cfg?: Pick<Config, "outputDir">): string {
  const root = outputRoot(cfg);
  fs.mkdirSync(websitesDir(cfg), { recursive: true });
  fs.mkdirSync(exportsDir(cfg), { recursive: true });
  const readme = path.join(root, "README.txt");
  if (!fs.existsSync(readme))
    fs.writeFileSync(
      readme,
      `${BRAND.name} (${BRAND.repoUrl})\r\n\r\nwebsites\\  one folder per converted website: open it with "${BRAND.slug} edit <folder>"\r\n           report: <website>\\.site-converter\\report.html, built site: <website>\\dist\r\nexports\\   ZIP files ready to upload to any hosting\r\n\r\nChange this location with "${BRAND.slug} setup".\r\n`,
    );
  return root;
}

/** Converted websites in the websites folder, newest first. */
export function listProjects(cfg?: Pick<Config, "outputDir">): { name: string; dir: string; modified: number }[] {
  const dir = websitesDir(cfg);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, "src", "data", "site.json")))
    .map((e) => ({ name: e.name, dir: path.join(dir, e.name), modified: fs.statSync(path.join(dir, e.name, "src", "data", "site.json")).mtimeMs }))
    .sort((a, b) => b.modified - a.modified);
}

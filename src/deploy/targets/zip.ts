import path from "node:path";
import { ensureOutputFolders, exportsDir } from "../../core/workspace.js";
import { buildSite } from "../../generate/build.js";
import type { DeployTarget } from "../types.js";
import { slugify } from "../util.js";
import { zipDir } from "../zip.js";

export const zipTarget: DeployTarget = {
  id: "zip",
  label: "Download as ZIP",
  hint: "upload to any hosting (cPanel/FTP)",
  async deploy({ project, ui, cfg }) {
    const b = await ui.task("Building…", () => buildSite(project));
    if (!b.ok) throw new Error(`Build failed:\n${b.output.slice(-1500)}`);
    // exports live in the dedicated folder: <Documents>/Site Converter/exports
    ensureOutputFolders(cfg);
    const out = path.join(exportsDir(cfg), `${slugify(project.site<{ name: string }>().name)}-website-${new Date().toISOString().slice(0, 10)}.zip`);
    const z = zipDir(project.distDir, out);
    return {
      message: `ZIP ready: ${out} (${z.files} files, ${(z.bytes / 1024 / 1024).toFixed(1)} MB). Upload its contents to your hosting's public folder (often public_html).`,
      links: [{ label: "ZIP file", url: out }],
    };
  },
};

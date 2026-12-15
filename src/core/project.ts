import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND } from "../brand.js";

export interface ProjectState {
  version: 1;
  sourceUrl: string;
  createdAt: string;
  updatedAt: string;
  step: "created" | "captured" | "generated" | "built" | "approved" | "deployed";
  scores?: Record<string, { desktop?: number; mobile?: number; rounds: number }>;
  deploy?: { github?: { repo: string; url?: string }; vercel?: { project: string; url?: string } };
}

export class Project {
  constructor(public dir: string) {}
  get work() {
    return path.join(this.dir, BRAND.workDir);
  }
  get dataDir() {
    return path.join(this.dir, "src", "data");
  }
  get pagesDir() {
    return path.join(this.dataDir, "pages");
  }
  get publicDir() {
    return path.join(this.dir, "public");
  }
  get distDir() {
    return path.join(this.dir, "dist");
  }
  get statePath() {
    return path.join(this.work, "state.json");
  }
  get capturePath() {
    return path.join(this.work, "capture.json");
  }
  get siteJsonPath() {
    return path.join(this.dataDir, "site.json");
  }

  exists(): boolean {
    return fs.existsSync(this.statePath);
  }

  /** State, or an empty object for projects created before state tracking. */
  stateOrEmpty(): Partial<ProjectState> {
    return this.exists() ? this.state() : {};
  }

  state(): ProjectState {
    return JSON.parse(fs.readFileSync(this.statePath, "utf8"));
  }
  saveState(patch: Partial<ProjectState>) {
    const cur = this.exists() ? this.state() : ({} as ProjectState);
    const next = { ...cur, ...patch, updatedAt: new Date().toISOString() } as ProjectState;
    fs.mkdirSync(this.work, { recursive: true });
    fs.writeFileSync(this.statePath, JSON.stringify(next, null, 2));
    return next;
  }

  readJson<T = any>(p: string): T {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  }
  writeJson(p: string, v: unknown) {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(v, null, 2) + "\n");
  }

  site<T = any>(): T {
    return this.readJson<T>(this.siteJsonPath);
  }
  pageFile(id: string) {
    return path.join(this.pagesDir, `${id}.json`);
  }
  pages(): any[] {
    if (!fs.existsSync(this.pagesDir)) return [];
    return fs
      .readdirSync(this.pagesDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => this.readJson(path.join(this.pagesDir, f)));
  }
}

/** Location of the bundled base template (works from src/ with tsx and from dist/ after build). */
/**
 * Find a folder shipped with the tool (template/, agents/) from wherever the code runs:
 * dist/ (npm package, portable bundle) or src/ (development, tests).
 */
export function findPackageDir(name: string, marker: string): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    const c = path.join(dir, name);
    if (fs.existsSync(path.join(c, marker))) return c;
    dir = path.dirname(dir);
  }
  throw new Error(`The tool's "${name}" folder is missing. Reinstall the tool.`);
}

export function templateDir(): string {
  return findPackageDir("template", "package.json");
}

/** Copy the base template into a new project folder (never overwrites an existing project). */
export function createProjectFromTemplate(dir: string): Project {
  const src = templateDir();
  fs.mkdirSync(dir, { recursive: true });
  const skip = new Set(["node_modules", "dist", ".astro"]);
  const copy = (from: string, to: string) => {
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      if (skip.has(e.name)) continue;
      const a = path.join(from, e.name),
        b = path.join(to, e.name === "_gitignore" ? ".gitignore" : e.name);
      if (e.isDirectory()) {
        fs.mkdirSync(b, { recursive: true });
        copy(a, b);
      } else if (!fs.existsSync(b)) fs.copyFileSync(a, b);
    }
  };
  copy(src, dir);
  // sample page from the template is replaced by the converted pages
  const sample = path.join(dir, "src", "data", "pages", "home.json");
  if (fs.existsSync(sample)) fs.rmSync(sample);
  return new Project(dir);
}

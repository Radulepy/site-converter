import type { Config } from "../core/config.js";
import type { Project } from "../core/project.js";
import type { Prompter } from "../core/prompter.js";

export interface DeployContext {
  project: Project;
  cfg: Config;
  ui: Prompter;
  /** Persist config changes (e.g. a remembered token) */
  saveConfig(cfg: Config): void;
}

export interface DeployResult {
  /** Public website URL */
  url?: string;
  /** Other useful links (repo, build log, dashboard) */
  links?: { label: string; url: string }[];
  message?: string;
}

/**
 * A place to publish the site. To add one (Netlify, Cloudflare Pages, FTP…):
 * create src/deploy/targets/<id>.ts exporting a DeployTarget and add it to src/deploy/targets/index.ts,
 * or call registerDeployTarget() from a plugin.
 */
export interface DeployTarget {
  id: string;
  label: string;
  hint?: string;
  deploy(ctx: DeployContext): Promise<DeployResult>;
}

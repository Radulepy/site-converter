import { BUILTIN_DEPLOY_TARGETS } from "./targets/index.js";
import type { DeployTarget } from "./types.js";

export type { DeployContext, DeployResult, DeployTarget } from "./types.js";

const targets = new Map<string, DeployTarget>(BUILTIN_DEPLOY_TARGETS.map((t) => [t.id, t]));

/** Add or replace a deploy target (e.g. Netlify, Cloudflare Pages, FTP) from a plugin. */
export function registerDeployTarget(t: DeployTarget): void {
  targets.set(t.id, t);
}
export function listDeployTargets(): DeployTarget[] {
  return [...targets.values()];
}
export function getDeployTarget(id: string): DeployTarget {
  const t = targets.get(id);
  if (!t) throw new Error(`Unknown deploy target "${id}". Available: ${[...targets.keys()].join(", ")}`);
  return t;
}

/** Things the user should know before publishing (e.g. a contact form without a backend). */
export function deployWarnings(
  pages: { sections?: unknown[] }[],
  site: { forms?: { endpoint?: string }; credit?: boolean },
): { level: "warn" | "info"; message: string }[] {
  const out: { level: "warn" | "info"; message: string }[] = [];
  const hasForm = pages.some((pg) => JSON.stringify(pg.sections || []).includes('"type":"contact"'));
  if (hasForm && !site.forms?.endpoint)
    out.push({
      level: "warn",
      message:
        'The contact form is not connected yet: visitors will see a "not connected" note. Set forms.endpoint in src/data/site.json when your form backend is ready.',
    });
  if (site.credit !== false)
    out.push({ level: "info", message: 'A tiny "Built with … by KronWeb.ro" line is in the footer (remove with "credit": false in site.json).' });
  return out;
}

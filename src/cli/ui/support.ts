import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BRAND } from "../../brand.js";
import { configDir } from "../../core/config.js";
import { c, VERSION } from "./theme.js";

const osName = () => (process.platform === "win32" ? "Windows" : process.platform === "darwin" ? "macOS" : "Linux");

/**
 * A pre-filled GitHub issue link for unexpected errors (version, OS and the error; never URLs, keys or file contents).
 * Field names match .github/ISSUE_TEMPLATE/bug_report.yml.
 */
export function bugReportUrl(err: unknown, context: { provider?: string; platform?: string } = {}): string {
  const e = err as Error;
  const scrub = (s: string) =>
    s
      .replace(/https?:\/\/\S+/g, "<url>")
      .replace(/\b(sk|xai|AIza|ghp|gho|github_pat|vcp)[-_A-Za-z0-9]{10,}/g, "<secret>")
      .split(os.homedir())
      .join("~");
  const params = new URLSearchParams({
    template: "bug_report.yml",
    title: `Error: ${scrub(String(e?.message || err)).slice(0, 80)}`,
    version: VERSION,
    provider: context.provider ?? "",
    platform: context.platform ?? "",
    output: scrub(String(e?.stack || e?.message || err)).slice(0, 1200),
  });
  return `${BRAND.repoUrl}/issues/new?${params}`;
}

/** Print the friendly "please report this" block for errors we did not expect. */
export function printBugReport(err: unknown, context?: { provider?: string; platform?: string }): void {
  console.error(c.dim(`\nThis looks like a bug in ${BRAND.name}. Reporting it helps (${osName()}, v${VERSION}):`));
  console.error(c.accent(bugReportUrl(err, context)));
}

/**
 * Once a day, check npm for a newer version (1.5 s timeout, never blocks or fails the command).
 * Off in CI and with SITE_CONVERTER_NO_UPDATE_CHECK=1.
 */
export async function updateNotice(): Promise<string | null> {
  if (process.env.CI || process.env[`${BRAND.envPrefix}_NO_UPDATE_CHECK`]) return null;
  const stamp = path.join(configDir(), "update-check.json");
  try {
    const last = JSON.parse(fs.readFileSync(stamp, "utf8"));
    if (Date.now() - last.at < 24 * 3600_000) return newer(last.latest);
  } catch {
    /* first check */
  }
  try {
    const r = await fetch(`https://registry.npmjs.org/${BRAND.slug}/latest`, { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return null;
    const latest = String(((await r.json()) as { version?: string }).version || "");
    fs.mkdirSync(path.dirname(stamp), { recursive: true });
    fs.writeFileSync(stamp, JSON.stringify({ at: Date.now(), latest }));
    return newer(latest);
  } catch {
    return null;
  }
}

function newer(latest: string): string | null {
  const v = (s: string) => s.split(".").map((n) => parseInt(n, 10) || 0);
  const [a, b] = [v(latest), v(VERSION)];
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) > (b[i] ?? 0))
      return `Update available: ${VERSION} → ${latest}. Run ${c.accent(`npm i -g ${BRAND.slug}`)} or download it from ${BRAND.repoUrl}/releases`;
    if ((a[i] ?? 0) < (b[i] ?? 0)) return null;
  }
  return null;
}

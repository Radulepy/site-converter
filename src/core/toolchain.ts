import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { unzipSync } from "fflate";
import { BRAND } from "../brand.js";
import { configDir } from "./config.js";
import { run } from "./exec.js";
import { templateDir } from "./project.js";

/**
 * Everything the tool needs on the computer, managed by the tool itself:
 * the websites it generates need a recent Node.js (Astro's requirement), which may be newer than the one installed.
 * Rule: use the computer's Node when it is new enough; otherwise download a private copy (verified with nodejs.org's
 * SHA-256 checksums) into the tool's folder and use it only for building websites. The system Node is never changed,
 * so older versions keep working for other projects.
 */

export interface NodeRuntime {
  /** node executable */
  node: string;
  /** npm-cli.js of that Node (null: use npm from PATH) */
  npmCli: string | null;
  version: string;
  source: "configured" | "self" | "system" | "managed";
  /** folder to put first on PATH so tools spawned by npm (astro) use the same Node */
  binDir: string;
}

/** Node version this tool itself needs (package.json → engines.node; its dependencies require 22.12+). */
export const TOOL_NODE_RANGE = ">=22.12";

// ---------- version ranges (the subset package.json "engines" use) ----------

const parse = (v: string) =>
  v
    .replace(/^v/, "")
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
const cmp = (a: string, b: string) => {
  const [x, y] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};

/** Does `version` satisfy `range`? Supports >=, >, <=, <, =, ^, ~, x-ranges, spaces (and) and || (or). */
export function satisfies(version: string, range: string): boolean {
  return range.split("||").some((alt) =>
    alt
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .every((c) => {
        const m = /^(>=|<=|>|<|=|\^|~)?v?(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?$/.exec(c);
        if (!m) return c === "*" || c === "x";
        const [, op = "", maj, min, pat] = m;
        const wild = min === undefined || min === "x" || min === "*" ? "minor" : pat === undefined || pat === "x" || pat === "*" ? "patch" : "";
        const base = `${maj}.${wild === "minor" ? 0 : min}.${wild ? 0 : pat}`;
        const d = cmp(version, base);
        const [vM, vm] = parse(version);
        switch (op) {
          case ">=":
            return d >= 0;
          case ">":
            return d > 0;
          case "<=":
            return d <= 0;
          case "<":
            return d < 0;
          case "^":
            return d >= 0 && vM === Number(maj) && (Number(maj) > 0 || vm === Number(min ?? 0));
          case "~":
            return d >= 0 && vM === Number(maj) && (wild === "minor" || vm === Number(min));
          default:
            if (wild === "minor") return vM === Number(maj);
            if (wild === "patch") return vM === Number(maj) && vm === Number(min);
            return d === 0;
        }
      }),
  );
}

/** Node version the generated websites need (template/package.json → engines.node, kept in sync with Astro). */
export function siteNodeRange(): string {
  try {
    return JSON.parse(fs.readFileSync(path.join(templateDir(), "package.json"), "utf8")).engines?.node || ">=22.12";
  } catch {
    return ">=22.12";
  }
}

// ---------- finding Node ----------

function npmCliNextTo(node: string): string | null {
  const dir = path.dirname(node);
  for (const c of [path.join(dir, "node_modules", "npm", "bin", "npm-cli.js"), path.join(dir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js")])
    if (fs.existsSync(c)) return c;
  return null;
}

async function versionOf(node: string): Promise<string | null> {
  const r = await run(node, ["--version"], { timeoutMs: 15_000 });
  return r.code === 0 ? r.output.trim().replace(/^v/, "") : null;
}

/** node on PATH (may differ from the Node running this tool, e.g. a portable bundle). */
async function nodeOnPath(): Promise<string | null> {
  const r = await run(process.platform === "win32" ? "where" : "which", ["node"], { timeoutMs: 10_000 });
  const first = r.code === 0 ? r.output.split(/\r?\n/).find((l) => l.trim()) : undefined;
  return first?.trim() || null;
}

export function runtimesDir(): string {
  return path.join(configDir(), "runtimes");
}

function managedRuntimes(): { node: string; version: string }[] {
  const dir = runtimesDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .map((d) => /^node-v(\d+\.\d+\.\d+)-/.exec(d) && { dir: path.join(dir, d), version: /^node-v(\d+\.\d+\.\d+)-/.exec(d)![1] })
    .filter((x): x is { dir: string; version: string } => !!x)
    .map((x) => ({ node: process.platform === "win32" ? path.join(x.dir, "node.exe") : path.join(x.dir, "bin", "node"), version: x.version }))
    .filter((x) => fs.existsSync(x.node))
    .sort((a, b) => cmp(b.version, a.version));
}

/** What the CLI does with the Node running it: go on, restart on a private copy, or offer to download one. */
export function nodePlan(running: string, found?: { node: string }): "run" | "switch" | "download" {
  if (satisfies(running, TOOL_NODE_RANGE)) return "run";
  return found ? "switch" : "download";
}

/** Range for a private copy: the stricter of the tool's and the websites' requirement, so one copy serves both. */
export function privateNodeRange(): string {
  const site = siteNodeRange();
  return satisfies("22.12.0", site) ? TOOL_NODE_RANGE : site;
}

/** Newest private Node copy (downloaded earlier by the tool or a launcher) that satisfies `range`, if any. */
export function privateNode(range: string): { node: string; version: string } | undefined {
  return managedRuntimes().find((x) => satisfies(x.version, range));
}

const runtime = (node: string, version: string, source: NodeRuntime["source"]): NodeRuntime => ({
  node,
  npmCli: npmCliNextTo(node),
  version,
  source,
  binDir: path.dirname(node),
});

/** What is on the computer, for `doctor`: every Node found and whether it can build websites. */
export async function nodeInventory() {
  const range = siteNodeRange();
  const found: { where: string; node: string; version: string; ok: boolean }[] = [];
  const add = (where: string, node: string, version: string | null) => {
    if (version && !found.some((f) => f.node === node)) found.push({ where, node, version, ok: satisfies(version, range) });
  };
  const configured = process.env[`${BRAND.envPrefix}_NODE`];
  if (configured) add("configured", configured, await versionOf(configured));
  add("running this tool", process.execPath, process.versions.node);
  const p = await nodeOnPath();
  if (p) add("on PATH", p, await versionOf(p));
  for (const m of managedRuntimes()) add("private copy", m.node, m.version);
  return { range, found };
}

// ---------- downloading Node ----------

const MIRROR = () => (process.env[`${BRAND.envPrefix}_NODE_MIRROR`] || "https://nodejs.org/dist").replace(/\/+$/, "");
/** Used when the release list can't be read (offline mirror without index.json). */
const PINNED = "22.23.5";

function platformAsset(version: string): { name: string; ext: "zip" | "tar.gz" } {
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  if (process.platform === "win32") return { name: `node-v${version}-win-${arch}`, ext: "zip" };
  if (process.platform === "darwin") return { name: `node-v${version}-darwin-${arch}`, ext: "tar.gz" };
  return { name: `node-v${version}-linux-${arch}`, ext: "tar.gz" };
}

/** Newest Node release (LTS preferred) that satisfies the range. */
async function pickVersion(range: string): Promise<string> {
  try {
    const r = await fetch(`${MIRROR()}/index.json`, { signal: AbortSignal.timeout(20_000) });
    const list = (await r.json()) as { version: string; lts: string | false }[];
    const ok = list.map((x) => ({ v: x.version.replace(/^v/, ""), lts: !!x.lts })).filter((x) => satisfies(x.v, range));
    const best = ok.filter((x) => x.lts).sort((a, b) => cmp(b.v, a.v))[0] ?? ok.sort((a, b) => cmp(b.v, a.v))[0];
    if (best) return best.v;
  } catch {
    /* use the pinned version */
  }
  if (satisfies(PINNED, range)) return PINNED;
  throw new Error(`No Node.js release found for ${range}.`);
}

async function download(url: string): Promise<Buffer> {
  const r = await fetch(url, { signal: AbortSignal.timeout(600_000) });
  if (!r.ok) throw new Error(`download failed (HTTP ${r.status}): ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Download, verify (SHA-256 from SHASUMS256.txt) and unpack a private Node into the tool's folder. */
export async function installNode(range: string, log: (m: string) => void = () => {}): Promise<NodeRuntime> {
  const version = await pickVersion(range);
  const { name, ext } = platformAsset(version);
  const file = `${name}.${ext}`;
  log(`Downloading Node.js ${version} for building websites (one time, about 30 MB)…`);
  const [archive, sums] = await Promise.all([download(`${MIRROR()}/v${version}/${file}`), download(`${MIRROR()}/v${version}/SHASUMS256.txt`)]);
  const expected = sums
    .toString("utf8")
    .split(/\r?\n/)
    .find((l) => l.trim().endsWith(` ${file}`) || l.trim().endsWith(`*${file}`))
    ?.split(/\s+/)[0];
  const actual = createHash("sha256").update(archive).digest("hex");
  if (!expected || expected !== actual) throw new Error(`Node.js download could not be verified (checksum mismatch for ${file}). Nothing was installed.`);

  const dir = runtimesDir();
  const tmp = path.join(dir, `.tmp-${process.pid}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  log(`Unpacking Node.js ${version}…`);
  try {
    if (ext === "zip") {
      for (const [p, data] of Object.entries(unzipSync(new Uint8Array(archive)))) {
        const out = path.join(tmp, p);
        if (path.relative(tmp, out).startsWith("..")) continue; // zip-slip guard
        if (p.endsWith("/")) fs.mkdirSync(out, { recursive: true });
        else {
          fs.mkdirSync(path.dirname(out), { recursive: true });
          fs.writeFileSync(out, data);
        }
      }
    } else {
      const tgz = path.join(tmp, file);
      fs.writeFileSync(tgz, archive);
      const r = await run("tar", ["-xzf", tgz, "-C", tmp], { timeoutMs: 300_000 });
      fs.rmSync(tgz, { force: true });
      if (r.code !== 0) throw new Error(`could not unpack Node.js: ${r.output.slice(-300)}`);
    }
    const target = path.join(dir, name);
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(path.join(tmp, name), target);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const m = managedRuntimes().find((x) => x.version === version);
  if (!m) throw new Error("Node.js was unpacked but its executable was not found.");
  log(`Node.js ${version} ready (private copy, your system Node was not changed).`);
  return runtime(m.node, m.version, "managed");
}

// ---------- the Node used to build websites ----------

/** npm for a generated website, run with the site runtime (and that Node first on PATH for astro). */
export async function siteNpm(args: string[], cwd: string, onLine?: (l: string) => void, timeoutMs = 600_000) {
  const rt = await siteRuntime();
  const cmd = rt.npmCli ? rt.node : process.platform === "win32" ? "npm.cmd" : "npm";
  return run(cmd, rt.npmCli ? [rt.npmCli, ...args] : args, {
    cwd,
    onLine,
    timeoutMs,
    env: { ...runtimeEnv(rt), npm_config_fund: "false", npm_config_audit: "false", npm_config_update_notifier: "false" },
  });
}

let cached: Promise<NodeRuntime> | null = null;

/**
 * The Node that builds generated websites: configured ($SITE_CONVERTER_NODE) → the Node running this tool →
 * node on PATH → a private copy → download one. Cached for the session.
 */
export function siteRuntime(log: (m: string) => void = () => {}): Promise<NodeRuntime> {
  cached ??= (async () => {
    const range = siteNodeRange();
    const configured = process.env[`${BRAND.envPrefix}_NODE`];
    if (configured) {
      const v = await versionOf(configured);
      if (v && satisfies(v, range)) return runtime(configured, v, "configured");
      log(`${configured} is Node ${v ?? "?"}, websites need ${range}: looking for another one.`);
    }
    const ignoreSystem = process.env[`${BRAND.envPrefix}_IGNORE_SYSTEM_NODE`] === "1"; // tests
    if (!ignoreSystem && satisfies(process.versions.node, range)) return runtime(process.execPath, process.versions.node, "self");
    if (!ignoreSystem) {
      const p = await nodeOnPath();
      const v = p ? await versionOf(p) : null;
      if (p && v && satisfies(v, range)) return runtime(p, v, "system");
    }
    const m = managedRuntimes().find((x) => satisfies(x.version, range));
    if (m) return runtime(m.node, m.version, "managed");
    log(`Your Node.js ${process.versions.node} is older than what the website builder needs (${range}).`);
    return installNode(range, log);
  })();
  cached.catch(() => {
    cached = null; // allow a retry after a failed download
  });
  return cached;
}

/** Environment that makes child processes (npm → astro) use this runtime's node. */
export function runtimeEnv(rt: NodeRuntime): NodeJS.ProcessEnv {
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") || "PATH";
  return { [key]: `${rt.binDir}${path.delimiter}${process.env[key] ?? ""}` };
}

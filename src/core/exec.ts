import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** Find npm: next to the running Node (portable builds ship it), otherwise on PATH. */
export function npmCommand(): { cmd: string; args: string[] } {
  const dir = path.dirname(process.execPath);
  const candidates = [
    path.join(dir, "node_modules", "npm", "bin", "npm-cli.js"), // Windows layout
    path.join(dir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"), // Unix layout
  ];
  const cli = candidates.find((c) => fs.existsSync(c));
  if (cli) return { cmd: process.execPath, args: [cli] };
  return { cmd: process.platform === "win32" ? "npm.cmd" : "npm", args: [] };
}

export interface RunResult {
  code: number;
  output: string;
}

export function run(
  cmd: string,
  args: string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv; onLine?: (l: string) => void; timeoutMs?: number } = {},
): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      env: { ...process.env, ...opts.env },
      shell: process.platform === "win32" && cmd.endsWith(".cmd"),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    const onData = (d: Buffer) => {
      const t = d.toString();
      output += t;
      if (output.length > 400_000) output = output.slice(-200_000);
      t.split(/\r?\n/)
        .filter(Boolean)
        .forEach((l) => opts.onLine?.(l));
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    let timer: NodeJS.Timeout | undefined;
    if (opts.timeoutMs) timer = setTimeout(() => child.kill(), opts.timeoutMs);
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? 1, output });
    });
    child.on("error", (e) => {
      if (timer) clearTimeout(timer);
      resolve({ code: 1, output: String(e) });
    });
  });
}

export function npm(args: string[], cwd: string, onLine?: (l: string) => void, timeoutMs = 600_000) {
  const n = npmCommand();
  return run(n.cmd, [...n.args, ...args], {
    cwd,
    onLine,
    timeoutMs,
    env: { npm_config_fund: "false", npm_config_audit: "false", npm_config_update_notifier: "false" },
  });
}

export async function hasGit(): Promise<boolean> {
  const r = await run("git", ["--version"]);
  return r.code === 0;
}

export function git(args: string[], cwd: string, env: NodeJS.ProcessEnv = {}) {
  return run("git", args, { cwd, env: { GIT_TERMINAL_PROMPT: "0", ...env } });
}

/**
 * Environment that authenticates git over HTTPS with a token WITHOUT putting it in the command line
 * (visible in process lists) or in .git/config.
 */
export function gitTokenEnv(token: string, host = "github.com"): NodeJS.ProcessEnv {
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `http.https://${host}/.extraheader`, GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}` };
}

/**
 * CLI entry point. Checks the Node.js version BEFORE loading the rest of the tool, so someone with an old Node
 * (or `npx` on an old computer) gets a plain question instead of a crash:
 *   "Your Node.js is too old. Download a private copy now? (Y/n)"
 * On yes it downloads a checksum-verified Node into the tool's folder (shared with the website builder) and restarts
 * the tool on it. The computer's own Node is never changed. Only light modules (no AI SDK, no UI) load before the check.
 */
import { spawn } from "node:child_process";
import readline from "node:readline/promises";
import { BRAND } from "../brand.js";
import { installNode, nodePlan, privateNode, privateNodeRange, TOOL_NODE_RANGE } from "../core/toolchain.js";

const downloadRange = privateNodeRange;

async function ask(question: string): Promise<boolean> {
  if (!process.stdin.isTTY || process.env.CI) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const a = (await rl.question(question)).trim().toLowerCase();
    return a === "" || a === "y" || a === "yes" || a === "da" || a === "j" || a === "ja";
  } finally {
    rl.close();
  }
}

function restartOn(node: string): void {
  const sep = process.platform === "win32" ? ";" : ":";
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") || "PATH";
  const child = spawn(node, [process.argv[1]!, ...process.argv.slice(2)], {
    stdio: "inherit",
    env: { ...process.env, [key]: `${node.replace(/[\\/][^\\/]+$/, "")}${sep}${process.env[key] ?? ""}` },
  });
  child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
  child.on("error", (e) => {
    console.error(`✗ Could not start ${node}: ${e.message}`);
    process.exit(1);
  });
}

async function main(): Promise<void> {
  const running = process.versions.node;
  const found = privateNode(downloadRange());
  const plan = nodePlan(running, found);
  if (plan === "run") {
    await import("./index.js");
    return;
  }
  if (plan === "switch") return restartOn(found!.node);

  console.log(
    `\n${BRAND.name} needs a newer Node.js than the one on this computer (you have ${running}, it needs ${TOOL_NODE_RANGE.replace(">=", "")} or newer).\n` +
      `It can download a private copy now (about 30 MB, checked against nodejs.org's fingerprints).\n` +
      `It is used only by ${BRAND.name}. Nothing else on your computer changes.\n`,
  );
  if (!(await ask("Download it now? (Y/n) "))) {
    console.log(`\nNothing was downloaded. To continue later, run ${BRAND.slug} again and answer Y, or install Node.js LTS from https://nodejs.org.`);
    process.exit(1);
  }
  try {
    const rt = await installNode(downloadRange(), (m) => console.log(m));
    console.log("");
    restartOn(rt.node);
  } catch (e) {
    console.error(`\n✗ ${(e as Error).message}\nCheck your internet connection and try again, or install Node.js LTS from https://nodejs.org.`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(`✗ ${(e as Error)?.message || e}`);
  process.exit(1);
});

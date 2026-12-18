import path from "node:path";
import * as p from "@clack/prompts";
import { maskKey } from "../../core/config.js";
import { run } from "../../core/exec.js";
import { bail } from "./prompt.js";

/**
 * Keys and tokens, asked so that anyone can enter them.
 * In the classic Windows command window Ctrl+V does not paste into interactive prompts (only right-click does),
 * so the default is "paste from clipboard": copy the key in the browser, press Enter, and the tool reads the
 * clipboard itself. The key is never printed (only a masked preview) and never passed on a command line.
 */

/** A key copied from a web page or email: first non-empty line, without spaces or quotes around it. */
export function cleanSecret(raw: string): string {
  const line =
    raw
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean) ?? "";
  return line.replace(/^["'`]+|["'`]+$/g, "").trim();
}

/** Does this look like a key or token (one word, long enough)? */
export function looksLikeSecret(v: string): boolean {
  return v.length >= 16 && v.length <= 512 && !/\s/.test(v);
}

/** Text on the clipboard, or null when it can't be read on this computer. */
export async function readClipboard(): Promise<string | null> {
  const tries: [string, string[]][] =
    process.platform === "win32"
      ? [
          [
            path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
            ["-NoProfile", "-NonInteractive", "-Command", "Get-Clipboard -Raw"],
          ],
        ]
      : process.platform === "darwin"
        ? [["pbpaste", []]]
        : [
            ["wl-paste", ["--no-newline"]],
            ["xclip", ["-selection", "clipboard", "-o"]],
            ["xsel", ["--clipboard", "--output"]],
          ];
  for (const [cmd, args] of tries) {
    const r = await run(cmd, args, { timeoutMs: 10_000 });
    if (r.code === 0) return r.output;
  }
  return null;
}

const typeHint = process.platform === "win32" ? " (to paste here: right-click)" : "";

/** Ask for a key or token: from the clipboard (default) or typed. */
export async function askSecret(opts: { message: string; validate?: (v: string) => string | undefined }): Promise<string> {
  const check = (v: string) => opts.validate?.(v) ?? (v ? undefined : "Required");
  const typed = async () =>
    cleanSecret(bail(await p.password({ message: `${opts.message}${typeHint}`, mask: "•", validate: (v) => check(cleanSecret(v ?? "")) })));
  if (!process.stdin.isTTY || process.env.CI) return typed();

  let how = bail(
    await p.select({
      message: opts.message,
      initialValue: "clipboard",
      options: [
        { value: "clipboard", label: "Paste from clipboard", hint: "copy the key first (select it, Ctrl+C), then press Enter" },
        { value: "type", label: "Type it in" },
      ],
    }),
  );
  while (how === "clipboard") {
    const raw = await readClipboard();
    if (raw === null) {
      p.log.warn("The clipboard can't be read on this computer. Please type or paste the key instead.");
      return typed();
    }
    const v = cleanSecret(raw);
    const problem = !looksLikeSecret(v) ? "There is no key on the clipboard yet." : check(v);
    if (!problem) {
      p.log.success(`Key pasted: ${maskKey(v)}`);
      return v;
    }
    how = bail(
      await p.select({
        message: `${problem} Copy the key (select it, Ctrl+C), then press Enter.`,
        initialValue: "clipboard",
        options: [
          { value: "clipboard", label: "I copied it, paste now" },
          { value: "type", label: "Type it in instead" },
        ],
      }),
    );
  }
  return typed();
}

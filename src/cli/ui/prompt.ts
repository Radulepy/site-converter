import * as p from "@clack/prompts";

/** Unwrap a prompt answer; exit cleanly when the user presses Ctrl+C / Esc. */
export function bail<T>(v: T, message = "Cancelled."): Exclude<T, symbol> {
  if (p.isCancel(v)) {
    p.cancel(message);
    process.exit(0);
  }
  return v as Exclude<T, symbol>;
}

/**
 * Spinner that degrades to plain log lines when the output is not an interactive terminal
 * (CI, log files, AI agents), so logs stay readable.
 */
export function spinner() {
  if (process.stdout.isTTY && !process.env.CI) return p.spinner();
  let last = "";
  const line = (prefix: string, msg?: string) => {
    if (msg && msg !== last) {
      last = msg;
      console.log(`${prefix} ${msg}`);
    }
  };
  return {
    start: (m?: string) => line("…", m),
    message: (m?: string) => line("…", m),
    stop: (m?: string) => line("✓", m),
    error: (m?: string) => line("✗", m),
    cancel: (m?: string) => line("✗", m),
    clear: () => {},
    get isCancelled() {
      return false;
    },
  };
}

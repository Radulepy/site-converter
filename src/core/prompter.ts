/**
 * UI-agnostic questions. The CLI implements this with @clack/prompts; a desktop app or tests can
 * provide their own implementation. Engine code (deploy targets, plugins) only talks to this interface.
 */
export interface Prompter {
  text(opts: { message: string; initialValue?: string; placeholder?: string; validate?: (v: string) => string | undefined }): Promise<string>;
  password(opts: { message: string; validate?: (v: string) => string | undefined }): Promise<string>;
  confirm(opts: { message: string; initialValue?: boolean }): Promise<boolean>;
  select<T extends string>(opts: { message: string; options: { value: T; label: string; hint?: string }[]; initialValue?: T }): Promise<T>;
  info(message: string): void;
  warn(message: string): void;
  success(message: string): void;
  note(body: string, title?: string): void;
  /** Long-running work with status updates */
  task<R>(title: string, work: (status: (msg: string) => void) => Promise<R>): Promise<R>;
}

/** Non-interactive prompter: answers from a map (by message) or defaults. Useful for CI and tests. */
export function scriptedPrompter(answers: Record<string, string | boolean> = {}, log: (m: string) => void = console.log): Prompter {
  const pick = (message: string, fallback: unknown) => (message in answers ? answers[message] : fallback);
  return {
    text: async (o) => String(pick(o.message, o.initialValue ?? "")),
    password: async (o) => String(pick(o.message, "")),
    confirm: async (o) => Boolean(pick(o.message, o.initialValue ?? true)),
    select: async (o) => pick(o.message, o.initialValue ?? o.options[0]?.value) as never,
    info: log,
    warn: (m) => log(`! ${m}`),
    success: (m) => log(`✓ ${m}`),
    note: (b, t) => log(t ? `${t}\n${b}` : b),
    task: async (title, work) => {
      log(`… ${title}`);
      return work((m) => log(`… ${m}`));
    },
  };
}

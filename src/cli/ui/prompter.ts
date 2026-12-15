import * as p from "@clack/prompts";
import type { Prompter } from "../../core/prompter.js";
import { bail, spinner } from "./prompt.js";

/** Prompter backed by @clack/prompts (the interactive terminal UI). */
export const clackPrompter: Prompter = {
  text: async (o) =>
    bail(
      await p.text({
        message: o.message,
        initialValue: o.initialValue,
        placeholder: o.placeholder,
        validate: o.validate ? (v) => o.validate!(v ?? "") : undefined,
      }),
    ),
  password: async (o) => bail(await p.password({ message: o.message, mask: "•", validate: o.validate ? (v) => o.validate!(v ?? "") : undefined })),
  confirm: async (o) => bail(await p.confirm({ message: o.message, initialValue: o.initialValue })),
  select: async (o) => bail(await p.select({ message: o.message, initialValue: o.initialValue, options: o.options as never })) as never,
  info: (m) => p.log.info(m),
  warn: (m) => p.log.warn(m),
  success: (m) => p.log.success(m),
  note: (b, t) => p.note(b, t),
  task: async (title, work) => {
    const s = spinner();
    s.start(title);
    try {
      const r = await work((m) => s.message(m));
      s.stop(title.replace(/…$/, "") + " ✓");
      return r;
    } catch (e) {
      s.error(title.replace(/…$/, "") + " failed");
      throw e;
    }
  },
};

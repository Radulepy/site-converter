import { detectWpRest, readWordPress } from "../capture/wp.js";
import type { SourceAdapter } from "./types.js";

export const wordpressSource: SourceAdapter = {
  id: "wordpress",
  label: "WordPress (REST API)",
  detect: async (origin) => !!(await detectWpRest(origin)).api,
  async read(origin, { maxItems }) {
    const r = await readWordPress(origin, maxItems);
    return { platform: "WordPress", name: r.name, description: r.description, items: r.items, skipped: r.skipped };
  },
};

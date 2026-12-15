import type { SourceAdapter, SourceResult } from "./types.js";
import { wordpressSource } from "./wordpress.js";

export type { SourceAdapter, SourceItem, SourceResult } from "./types.js";

const sources = new Map<string, SourceAdapter>([[wordpressSource.id, wordpressSource]]);

export function registerSource(s: SourceAdapter): void {
  sources.set(s.id, s);
}
export function listSources(): SourceAdapter[] {
  return [...sources.values()];
}

/** First adapter that recognises the site reads it; otherwise null (crawler only). */
export async function readFromSources(origin: string, maxItems: number): Promise<(SourceResult & { adapter: string }) | null> {
  for (const s of sources.values()) {
    let ok = false;
    try {
      ok = await s.detect(origin);
    } catch {
      ok = false;
    }
    if (!ok) continue;
    try {
      return { ...(await s.read(origin, { maxItems })), adapter: s.id };
    } catch (e) {
      return { platform: s.label, items: [], skipped: [{ url: origin, reason: `${s.label}: ${(e as Error).message}` }], adapter: s.id };
    }
  }
  return null;
}

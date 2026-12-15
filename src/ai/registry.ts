import type { LanguageModel } from "ai";
import { BRAND } from "../brand.js";
import type { Config } from "../core/config.js";
import { BUILTIN_PROVIDERS } from "./providers/index.js";
import type { Price, ProviderDefinition } from "./types.js";

const providers = new Map<string, ProviderDefinition>(BUILTIN_PROVIDERS.map((p) => [p.id, p]));

/** Add or replace an AI provider (e.g. from a plugin). */
export function registerProvider(def: ProviderDefinition): void {
  providers.set(def.id, def);
}

export function listProviders(): ProviderDefinition[] {
  return [...providers.values()];
}

export function providerInfo(id: string): ProviderDefinition {
  const p = providers.get(id);
  if (!p) throw new Error(`Unknown AI provider "${id}". Available: ${[...providers.keys()].join(", ")}`);
  return p;
}

export function modelFor(cfg: Config, id: string = cfg.provider): string {
  return cfg.providers[id]?.model || providerInfo(id).defaultModel;
}

/** API key: environment first (SITE_CONVERTER_<ID>_KEY, then the provider's standard variables), then config. */
export function resolveApiKey(cfg: Config, id: string): string | undefined {
  const envs = [`${BRAND.envPrefix}_${id.toUpperCase()}_KEY`, ...(providers.get(id)?.envKeys ?? [])];
  for (const k of envs) if (process.env[k]) return process.env[k];
  return cfg.providers[id]?.apiKey;
}

/** Price per million tokens: user override → provider's verified price → free providers → unknown. */
export function priceFor(cfg: Config, id: string, model: string): Price | undefined {
  const def = providers.get(id);
  return cfg.providers[id]?.price ?? def?.prices?.[model] ?? (def?.free ? { input: 0, output: 0 } : undefined);
}

export function createModel(cfg: Config, id: string = cfg.provider): LanguageModel | null {
  const def = providerInfo(id);
  return def.create({ model: modelFor(cfg, id), apiKey: resolveApiKey(cfg, id), baseURL: cfg.providers[id]?.baseURL || def.defaultBaseURL });
}

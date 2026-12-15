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

/**
 * Price per million tokens: user override → provider's verified price → free providers → unknown.
 * A user override belongs to the configured model; another model of the same provider (e.g. an agent
 * routed to a cheaper model) uses its own known price when there is one.
 */
export function priceFor(cfg: Config, id: string, model: string): Price | undefined {
  const def = providers.get(id);
  const override = cfg.providers[id]?.price;
  const known = def?.prices?.[model];
  if (override && (!known || model === modelFor(cfg, id))) return override;
  return known ?? (def?.free ? { input: 0, output: 0 } : undefined) ?? override;
}

export function createModel(cfg: Config, id: string = cfg.provider, model?: string): LanguageModel | null {
  const def = providerInfo(id);
  return def.create({ model: model || modelFor(cfg, id), apiKey: resolveApiKey(cfg, id), baseURL: cfg.providers[id]?.baseURL || def.defaultBaseURL });
}

/** Where one agent's calls go. */
export interface AgentRoute {
  provider: string;
  model: string;
  /** Why an agent's own provider could not be used (falls back to the default). */
  warnings: string[];
}

/**
 * Resolve an agent's provider/model against the config. An agent may name its own provider and model
 * (e.g. a cheap model for analysis); when that provider is unknown or has no API key, the default is used.
 */
export function routeFor(cfg: Config, agent?: { id: string; provider?: string; model?: string }): AgentRoute {
  const warnings: string[] = [];
  let provider = cfg.provider;
  if (agent?.provider && agent.provider !== cfg.provider) {
    const def = providers.get(agent.provider);
    if (!def) warnings.push(`Agent "${agent.id}": unknown provider "${agent.provider}"; using ${cfg.provider}.`);
    else if (def.needsKey && !resolveApiKey(cfg, agent.provider))
      warnings.push(`Agent "${agent.id}": no API key for ${def.label}; using ${providerInfo(cfg.provider).label}. Add the key with \`setup\`.`);
    else provider = agent.provider;
  }
  const ownProvider = !agent?.provider || provider === agent.provider;
  const model = ownProvider && agent?.model ? agent.model : modelFor(cfg, provider);
  return { provider, model, warnings };
}

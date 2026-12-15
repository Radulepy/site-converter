import type { LanguageModel } from "ai";

export interface Price {
  /** USD per million input tokens */
  input: number;
  /** USD per million output tokens */
  output: number;
}

/**
 * An AI provider. To add one: create src/ai/providers/<id>.ts exporting a ProviderDefinition
 * and add it to src/ai/providers/index.ts (or call registerProvider() from a plugin).
 */
export interface ProviderDefinition {
  id: string;
  label: string;
  defaultModel: string;
  suggestedModels: string[];
  /** Does it need an API key? */
  needsKey: boolean;
  /** Environment variables checked for the key, in order */
  envKeys?: string[];
  keyUrl?: string;
  /** Shown in setup */
  note?: string;
  /** Short hint next to the name in menus */
  hint?: string;
  /** Default base URL (OpenAI-compatible servers) */
  defaultBaseURL?: string;
  /** Verified prices per model; users can override in config */
  prices?: Record<string, Price>;
  /** true = free (local / no AI) */
  free?: boolean;
  /** Return null for "no AI" providers (rules engine is used instead). */
  create(opts: { model: string; apiKey?: string; baseURL?: string }): LanguageModel | null;
}

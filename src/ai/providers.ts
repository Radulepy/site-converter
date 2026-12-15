import type { LanguageModel } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createXai } from "@ai-sdk/xai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { type Config, type ProviderId, resolveApiKey } from "../core/config.js";

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  defaultModel: string;
  suggestedModels: string[];
  needsKey: boolean;
  keyUrl?: string;
  note?: string;
}

export const PROVIDERS: ProviderInfo[] = [
  {
    id: "anthropic", label: "Claude (Anthropic)", defaultModel: "claude-sonnet-5-5",
    suggestedModels: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"],
    needsKey: true, keyUrl: "https://console.anthropic.com/settings/keys",
    note: "Recommended: strongest at turning screenshots into layouts.",
  },
  {
    id: "openai", label: "OpenAI (GPT)", defaultModel: "gpt-5.2",
    suggestedModels: ["gpt-5.2", "gpt-5.2-chat-latest", "gpt-5-mini"],
    needsKey: true, keyUrl: "https://platform.openai.com/api-keys",
  },
  {
    id: "google", label: "Google Gemini", defaultModel: "gemini-pro-latest",
    suggestedModels: ["gemini-pro-latest", "gemini-flash-latest"],
    needsKey: true, keyUrl: "https://aistudio.google.com/apikey",
  },
  {
    id: "xai", label: "xAI Grok", defaultModel: "grok-latest",
    suggestedModels: ["grok-latest", "grok-4.7"],
    needsKey: true, keyUrl: "https://console.x.ai",
  },
  {
    id: "local", label: "Local model (Ollama / LM Studio)", defaultModel: "qwen2.5vl:7b",
    suggestedModels: ["qwen2.5vl:7b", "llama3.2-vision", "gemma3:12b"],
    needsKey: false,
    note: "Free and offline, but much weaker. Fine for small edits; first builds will look rougher. Needs a vision model.",
  },
  {
    id: "mock", label: "No AI (rule-based, for testing)", defaultModel: "rules",
    suggestedModels: ["rules"], needsKey: false,
    note: "Builds the site with built-in rules only. Free, fast, less faithful.",
  },
];

export function providerInfo(id: ProviderId): ProviderInfo {
  return PROVIDERS.find((p) => p.id === id)!;
}

/** USD per million tokens. Only prices we have verified are listed; others can be set in the config. */
const KNOWN_PRICES: Record<string, { input: number; output: number }> = {
  // Claude API prices, December 2026 (platform.claude.com/docs/en/about-claude/pricing)
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-fable-5-2": { input: 8, output: 40 },
};

export function priceFor(cfg: Config, id: ProviderId, model: string): { input: number; output: number } | undefined {
  if (cfg.providers[id]?.price) return cfg.providers[id]!.price;
  if (id === "mock" || id === "local") return { input: 0, output: 0 };
  return KNOWN_PRICES[model];
}

export function modelFor(cfg: Config, id: ProviderId = cfg.provider): string {
  return cfg.providers[id]?.model || providerInfo(id).defaultModel;
}

export function createModel(cfg: Config, id: ProviderId = cfg.provider): LanguageModel | null {
  const model = modelFor(cfg, id);
  const apiKey = resolveApiKey(cfg, id);
  switch (id) {
    case "anthropic": return createAnthropic({ apiKey })(model);
    case "openai": return createOpenAI({ apiKey })(model);
    case "google": return createGoogleGenerativeAI({ apiKey })(model);
    case "xai": return createXai({ apiKey })(model);
    case "local":
      return createOpenAICompatible({
        name: "local",
        baseURL: cfg.providers.local?.baseURL || "http://localhost:11434/v1",
        apiKey: apiKey || "local",
      })(model);
    case "mock": return null;
  }
}

import { createAnthropic } from "@ai-sdk/anthropic";
import type { ProviderDefinition } from "../types.js";

export const anthropic: ProviderDefinition = {
  id: "anthropic",
  label: "Claude (Anthropic)",
  hint: "recommended",
  defaultModel: "claude-sonnet-5-5",
  suggestedModels: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"],
  needsKey: true,
  envKeys: ["ANTHROPIC_API_KEY"],
  keyUrl: "https://console.anthropic.com/settings/keys",
  note: "Recommended: strongest at turning screenshots into layouts.",
  // Claude API prices, December 2026 (platform.claude.com/docs/en/about-claude/pricing)
  prices: {
    "claude-opus-5-5": { input: 4, output: 20 },
    "claude-sonnet-5-5": { input: 2, output: 10 },
    "claude-haiku-5-5": { input: 0.1, output: 0.5 },
    "claude-fable-5-2": { input: 8, output: 40 },
  },
  create: ({ model, apiKey }) => createAnthropic({ apiKey })(model),
};

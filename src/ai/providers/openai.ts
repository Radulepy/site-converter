import { createOpenAI } from "@ai-sdk/openai";
import type { ProviderDefinition } from "../types.js";

export const openai: ProviderDefinition = {
  id: "openai",
  label: "OpenAI (GPT)",
  defaultModel: "gpt-6.2-sol",
  suggestedModels: ["gpt-6.2-sol", "gpt-6.3-astra", "gpt-5-mini"],
  needsKey: true,
  envKeys: ["OPENAI_API_KEY"],
  keyUrl: "https://platform.openai.com/api-keys",
  // OpenAI API prices (standard, up to 272K input tokens), December 2026 (developers.openai.com/api/docs/pricing)
  prices: {
    "gpt-6.2-sol": { input: 2, output: 10 },
    "gpt-6.3-astra": { input: 8, output: 40 },
  },
  create: ({ model, apiKey }) => createOpenAI({ apiKey })(model),
};

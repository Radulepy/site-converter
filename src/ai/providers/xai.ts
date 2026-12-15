import { createXai } from "@ai-sdk/xai";
import type { ProviderDefinition } from "../types.js";

export const xai: ProviderDefinition = {
  id: "xai",
  label: "xAI Grok",
  defaultModel: "grok-latest",
  suggestedModels: ["grok-latest", "grok-4.7"],
  needsKey: true,
  envKeys: ["XAI_API_KEY"],
  keyUrl: "https://console.x.ai",
  create: ({ model, apiKey }) => createXai({ apiKey })(model),
};

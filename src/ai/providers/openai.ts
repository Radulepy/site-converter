import { createOpenAI } from "@ai-sdk/openai";
import type { ProviderDefinition } from "../types.js";

export const openai: ProviderDefinition = {
  id: "openai",
  label: "OpenAI (GPT)",
  defaultModel: "gpt-5.2",
  suggestedModels: ["gpt-5.2", "gpt-5.2-chat-latest", "gpt-5-mini"],
  needsKey: true,
  envKeys: ["OPENAI_API_KEY"],
  keyUrl: "https://platform.openai.com/api-keys",
  create: ({ model, apiKey }) => createOpenAI({ apiKey })(model),
};

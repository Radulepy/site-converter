import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { ProviderDefinition } from "../types.js";

export const google: ProviderDefinition = {
  id: "google",
  label: "Google Gemini",
  defaultModel: "gemini-pro-latest",
  suggestedModels: ["gemini-pro-latest", "gemini-flash-latest"],
  needsKey: true,
  envKeys: ["GOOGLE_GENERATIVE_AI_API_KEY", "GEMINI_API_KEY"],
  keyUrl: "https://aistudio.google.com/apikey",
  create: ({ model, apiKey }) => createGoogleGenerativeAI({ apiKey })(model),
};

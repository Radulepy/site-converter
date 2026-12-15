import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { ProviderDefinition } from "../types.js";

/** Any OpenAI-compatible server: Ollama, LM Studio, llama.cpp, vLLM… */
export const local: ProviderDefinition = {
  id: "local",
  label: "Local model (Ollama / LM Studio)",
  hint: "free, offline, weaker",
  defaultModel: "qwen2.5vl:7b",
  suggestedModels: ["qwen2.5vl:7b", "llama3.2-vision", "gemma3:12b"],
  needsKey: false,
  free: true,
  defaultBaseURL: "http://localhost:11434/v1",
  note: "Free and offline, but much weaker. Fine for small edits; first builds will look rougher. Needs a vision model.",
  create: ({ model, apiKey, baseURL }) =>
    createOpenAICompatible({ name: "local", baseURL: baseURL || "http://localhost:11434/v1", apiKey: apiKey || "local" })(model),
};

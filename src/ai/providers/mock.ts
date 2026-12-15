import type { ProviderDefinition } from "../types.js";

/** "No AI": the built-in rules engine builds every page. Free and fast; less faithful. */
export const mock: ProviderDefinition = {
  id: "mock",
  label: "No AI (rule-based)",
  hint: "free",
  defaultModel: "rules",
  suggestedModels: ["rules"],
  needsKey: false,
  free: true,
  note: "Builds the site with built-in rules only. Free, fast, less faithful. Chat edits are not available.",
  create: () => null,
};

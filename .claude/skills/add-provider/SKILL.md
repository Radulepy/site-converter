---
name: add-provider
description: Add a new AI provider (model API) to Site Converter, e.g. Mistral, DeepSeek, OpenRouter, Azure OpenAI or Amazon Bedrock. Use when someone asks to support another model vendor or an OpenAI-compatible endpoint.
argument-hint: "[provider name]"
---

Add the AI provider $ARGUMENTS.

1. Read `src/ai/types.ts` (`ProviderDefinition`) and one existing provider, e.g. `src/ai/providers/openai.ts`, plus `local.ts` for OpenAI-compatible APIs.
2. Create `src/ai/providers/<id>.ts`:
   - Prefer the official Vercel AI SDK package (`@ai-sdk/<vendor>`); for OpenAI-compatible APIs reuse `@ai-sdk/openai-compatible` with a `defaultBaseURL`.
   - `envKeys`: the vendor's standard API key variable names.
   - `prices`: only prices you verified on the vendor's pricing page today, per million tokens, with a `// source: <url>, <date>` comment. Unknown prices are fine (the CLI then shows tokens only).
   - `suggestedModels`: vision-capable models only (pages are designed from screenshots).
3. Register it in `src/ai/providers/index.ts`.
4. Add a test in `test/unit/registries.test.ts` that the provider is listed and `priceFor` behaves.
5. Run `npm run lint && npm run typecheck && npm test`.
6. Mention the provider in README.md (providers table) and CHANGELOG.md ("Unreleased").

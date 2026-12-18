# AGENTS.md: Site Converter

Instructions for AI coding agents (Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI, Jules, Aider…) working on this repository.

This file is the single source of truth. `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md` and `.cursor/rules/site-converter.mdc` are generated from it: edit this file, then run `npm run agents:sync`. CI fails when they drift.

## What this project is

A Node.js CLI (TypeScript, ESM) that turns an existing website (WordPress first, any public site by crawling) into a fast static site:
capture → AI page design from screenshots → Astro build → visual comparison and fix rounds → review with chat edits → deploy (GitHub Pages, Vercel, ZIP).
Users are mostly non-technical (WordPress owners, agencies, early developers) on Windows and macOS. Astro is an internal detail they never see.

## Commands

| Task | Command |
|---|---|
| Install | `npm install` (Node 22.12+; 22.18+ to build from source) |
| Run from source | `npm run dev` (menu) · `npm run dev -- convert <url> --provider mock` (no AI, free) |
| **Before finishing any change** | `npm run lint && npm run typecheck && npm test` |
| Build CLI + library + types | `npm run build` |
| Full conversion test | `E2E_URL=<site you own> E2E_PROVIDER=mock npm run test:e2e` |
| Whole AI path without keys | `node test/fake-llm.mjs 11999`, then provider `local` with baseURL `http://127.0.0.1:11999/v1` |
| Regenerate agent instruction files | `npm run agents:sync` (check only: `npm run agents:check`) |
| Portable bundle for this OS | `npm run bundle` |

Keep your real settings safe while testing: `SITE_CONVERTER_HOME=/tmp/sc`. Pick a browser: `SITE_CONVERTER_BROWSER=/path/to/chrome`. Force fix rounds: `SITE_CONVERTER_MATCH_TARGET=99`.

## Where things are

| Path | Responsibility |
|---|---|
| `src/cli/` | Terminal UI only (commander, @clack/prompts). No business logic. |
| `src/core/` | UI-free engine: config, project, browser, `convertSite()`, errors, `Prompter`, `safety.ts` |
| `src/capture/` | Deep crawler (breadth-first, every link, every page screenshotted), in-page extractor (`extract.ts` runs in the browser), media download |
| `src/capture/graph.ts` | Knowledge tree: pages, links between them (and where), click depth, URL tree, orphans, redirects, one-page anchors |
| `src/capture/legal.ts` | Legal texts: legal page detection (8 languages), exact text, footer legal lines and badges, notes for a lawyer |
| `src/capture/responsive.ts` | Responsiveness rules run in the page (WCAG reflow and target size, viewport, small text, mobile parity) |
| `src/sources/` | Platform adapters (WordPress REST): extension point |
| `src/ai/` | Provider registry, model routing, `AIClient` (cost cap, ledger, cache, JSON validation): extension point |
| `agents/` | **AI agents: one Markdown file each = system prompt + model settings.** `partials/` holds shared text. |
| `src/agents/` | Agent loader (overrides: project → `$SITE_CONVERTER_AGENTS_DIR` → user → built-in) |
| `src/sections/` | Section types (zod schema + one-line doc the AI reads): extension point |
| `src/generate/` | Pipeline, rules engine (no-AI fallback), compose, build, audit, `checks.ts` (legal verification, link parity, responsive run), report |
| `src/edit/` | Chat edits, versions (git), undo |
| `src/deploy/` | Deploy targets (GitHub Pages, Vercel, ZIP): extension point |
| `src/index.ts` | Public library API |
| `template/` | Astro base template copied into every generated site (data-driven: `src/data/*.json`) |
| `test/unit/` | Vitest tests · `test/fake-llm.mjs` fake AI server |
| `scripts/` | e2e, bundle, rename, agents:sync |

## Rules

1. **Engine modules never import `src/cli/`.** Questions go through `Prompter` (`src/core/prompter.ts`), progress through `ConversionEvent`. A desktop app will reuse the engine.
2. **The AI designs layouts; it never writes the site's content.** Pages reference captured blocks (`{{p0.b3}}`) and code inserts the exact text and images. Only the `site-editor` agent may write new text, and only when the owner asks.
3. **Legal texts are copied, never written.** Legal pages (terms, privacy policy, Impressum, cookie policy…) take the content route with their exact HTML; legal footer lines and badges are kept verbatim; `verifyLegal` checks every sentence after the build. Never let an agent redesign, shorten or translate them, and keep the chat-edit guard in `src/edit/edit.ts`. Report problems (outdated ODR links, policy mismatches) as notes; don't change the text.
4. **Use the knowledge tree to check AI output.** Links the AI proposes (menu, footer) must point to pages or anchors that exist (`existingTargets`/`linkExists` in compose); `linkParity` measures whether the original links survived.
5. **Prompts live in `agents/*.md`**, never in TypeScript. Settings (model, temperature, limits) are in each file's front-matter. A security rule is appended in code to every prompt.
6. **Everything from the source site and from AI answers is untrusted.** Route it through `cleanHtml`, `sanitizeSpec`, `sanitizeCss`, `safeHref` (`src/core/safety.ts`, `src/generate/content.ts`) before it reaches a generated site. Never emit `<script>`, inline event handlers, `javascript:` URLs or iframes from unknown hosts.
7. **Secrets:** never write API keys or tokens into generated projects, logs, reports or command-line arguments (git auth uses `gitTokenEnv`). Never export private content (drafts, private pages, form submissions).
8. **One brand constant:** the product name comes from `BRAND` in `src/brand.ts`. Never hard-code "site-converter" or "Site Converter" elsewhere.
9. **Errors for users:** throw `SiteConverterError(code, message, hint)` with a plain-language hint about what to do next.
10. **Resilience:** one bad page, image or AI answer must never stop a conversion. Catch it, add a note or warning, fall back (rules engine), continue.
11. **Code style:** ESM with `.js` import suffixes; TypeScript strict; Biome formats (`npm run format`); small modules; JSDoc on exported functions.
12. **Template dependencies are pinned exactly** (Astro and integrations). Generated sites must build with plain `npm install && npm run build`.
13. **User-facing text** is short, plain English for non-technical people. Say what happened and what to do next. No stack traces unless a flag asks for them.
14. **Costs:** every AI call goes through `AIClient` (cost cap, ledger, cache). Estimate before spending; never add an unbounded loop of AI calls.

## Extending

- **AI provider:** `src/ai/providers/<id>.ts` exporting a `ProviderDefinition`, add to `src/ai/providers/index.ts`. List only verified prices, with a source comment.
- **AI agent behaviour:** edit `agents/<id>.md`. Judge changes with before/after match scores (report.html) on several sites.
- **Section type:** `defineSection()` in `src/sections/builtin.ts` + `template/src/components/sections/<Type>.astro`. A test checks every section has a component.
- **Deploy target:** `src/deploy/targets/<id>.ts` exporting a `DeployTarget`; ask questions only through `ctx.ui`.
- **Platform adapter:** `src/sources/<id>.ts` exporting a `SourceAdapter`; `detect()` is cheap, `read()` reports bad items in `skipped` instead of throwing.

## Tests

- Unit tests: `test/unit/*.test.ts`. Add one for every bug fix and every new module. No network in unit tests.
- Security code (`safety.ts`, `content.ts`) needs attack-payload tests (`javascript:` links, `onerror=`, `</style>` breakouts, prompt-injection text).
- Changes to capture, rules, agents or the template: also run the e2e conversion and compare match scores, links kept, legal verification and the mobile checks in the report.

## Pull requests

Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`). Update `CHANGELOG.md` under "Unreleased". Keep PRs focused.

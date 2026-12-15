# Changelog

All notable changes are documented here. Format: [Keep a Changelog](https://keepachangelog.com/), versions: [SemVer](https://semver.org/).

## [Unreleased]

### Added
- **AI agents as files:** `agents/analyzer.md`, `page-designer.md`, `page-fixer.md`, `site-editor.md` hold each agent's prompt and settings (provider, model, temperature, max tokens, screenshots per call). Overrides per user, per project or via `SITE_CONVERTER_AGENTS_DIR`; shared text in `agents/partials/`. New `site-converter agents` command (list, show, edit, set, reset, path) and menu entry.
- **Per-agent model routing** with per-model pricing: the cost estimate shows each agent's share; an agent whose provider has no key falls back to the default with a warning.
- **AI answer cache** (`.site-converter/ai-cache/`), `convert --resume` (rebuild from the saved capture) and `--no-cache`.
- **Speed and privacy report:** page weight, requests and third-party domains of each key page, original vs new; image optimization with sharp (resize to 1920px, recompress, strip EXIF/GPS).
- **GDPR:** click-to-load maps and videos (`privacy.consentEmbeds`), YouTube no-cookie player, tracker detection (Google Analytics/Tag Manager, Meta Pixel, Hotjar, Clarity…) with a warning; cookieless analytics (Plausible, Umami, Cloudflare) are carried over; legal pages are captured first and kept in the footer.
- **Languages:** interface texts in EN, RO, DE, FR, ES, IT, NL, PT (`site.json → strings` overrides); content-language detection fixes wrong `<html lang>` values.
- **SEO:** audit of the built site (title, description, h1, alt text, language, broken internal links) in the report and CLI; RSS feed (`/rss.xml`); redirects for old image URLs and `/feed/` (`_redirects`, `vercel.json`); text contrast fixed to WCAG AA (text colours only).
- **Coding agents:** `AGENTS.md` (single source) with generated `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`, `.cursor/rules/`; `npm run agents:sync` / `agents:check` (CI). Claude Code settings and skills (`/add-provider`, `/add-section`, `/tune-agent`, `/e2e`, `/release`). Generated sites get their own `AGENTS.md` set.
- `convert --json` (JSON lines for scripts and CI), daily update notice, pre-filled bug-report link for unexpected errors (secrets and URLs removed).
- Extension points with registries: AI providers (`src/ai/providers/`), platform sources (`src/sources/`), section types (`src/sections/`), deploy targets (`src/deploy/targets/`). All are also available at runtime through the library API.
- UI-free engine `convertSite()` with typed progress events, and a public programmatic API with type declarations.
- `Prompter` interface so engine code never depends on the terminal UI (ready for a desktop app).
- Config validation (zod) with versioning; invalid fields fall back to defaults.
- `SiteConverterError` with error codes and hints.
- Unit tests (Vitest), Biome lint/format, e2e script, VS Code setup, Dependabot, CI with lint/typecheck/test/build on Windows, macOS and Linux.
- Contributor guide, security policy, issue and PR templates.

### Security
- All AI output and captured content pass through one sanitizer: `javascript:`/`data:` links, event handlers, unknown iframes, CSS `@import`/external `url()`/`</style>` breakouts are removed; scripts in downloaded SVGs are stripped.
- Prompt-injection guard appended to every agent prompt (website text is data, not instructions).
- Git deploys pass the token through `GIT_CONFIG_*` environment variables instead of the remote URL.
- Preview server: stricter path check, malformed URLs answered with 400.
- AI calls time out (300 s, `SITE_CONVERTER_AI_TIMEOUT_MS`) and long pages are capped at 350 content blocks per request.

### Fixed
- Map/video blocks referenced inside text sections printed the raw URL as text.
- `npm run rename` now updates every file that mentions the product (and works on Windows).

### Changed
- Prompts moved from `src/generate/prompts.ts` to `agents/*.md` (the old functions remain as deprecated wrappers).
- Images are sent to the AI as file parts (AI SDK deprecation); SDK warnings no longer print over the spinner (set `DEBUG=1` to see them).
- Reported AI cost is per run; the total for the project folder is shown when different.
- Template sections are auto-registered from `template/src/components/sections/*.astro`; shared parts moved to `components/parts/`.
- AI section catalog and validation are generated from the section registry.
- `matchTarget` (visual match target for AI fix rounds) is now a setting.

## [0.1.0] - 2026-12-15

### Added
- First prototype: interactive CLI, capture (WordPress REST + browser crawl), screenshot-guided AI rebuild on an Astro base template, compare/fix loop, report, chat edits with undo, deploy to GitHub Pages / Vercel / ZIP, portable bundles.

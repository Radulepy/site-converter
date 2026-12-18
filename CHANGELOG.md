# Changelog

All notable changes are documented here. Format: [Keep a Changelog](https://keepachangelog.com/), versions: [SemVer](https://semver.org/).

## [Unreleased]

### Changed
- **README rewritten** for non-technical readers: start in 3 steps, plain-language feature list, FAQ answering common questions directly (also easier for search engines and AI assistants to quote).
- **OpenAI models:** default is now `gpt-6.2-sol` ($2 input / $10 output per million tokens); `gpt-6.3-astra` ($8 / $40), the newest and stronger one, is offered next. Both prices are known, so cost estimates and the spending cap work for them.

### Fixed
- `npm run bundle` on Windows no longer fails at the ZIP step when `powershell` is not on PATH.
- **API keys and tokens can be pasted on Windows:** in the classic command window Ctrl+V does not paste into the prompt, so the key question now offers "Paste from clipboard" first: copy the key, press Enter, and the tool reads the clipboard (only a masked preview is shown). Typing stays available, with a "right-click to paste" hint. Extra spaces, quotes and line breaks around a pasted key are removed. Same for GitHub and Vercel tokens.
- **Node.js requirement corrected to 22.12+** (was "20.10+"): the dependencies (AI SDK, commander, vitest, rolldown) no longer run on Node 20, which made `npm test` fail with "Cannot find native binding" on Windows. `doctor` now checks the real range.

### Added
- **Windows .exe:** `npm run exe` (after `npm run bundle`) builds `Site Converter.exe` in the project folder: one file to double-click, with Node.js and the app inside (a Node.js single executable application). It unpacks itself once into `%LOCALAPPDATA%\Site Converter` and then starts the tool; older unpacked versions are removed. About 140 MB, not stored in git, not code-signed yet. Every GitHub release now includes it as `site-converter-<version>-win-x64.exe`, and the README points Windows users to it first.
- **Dedicated output folder:** `<Documents>/Site Converter/` with `websites/<site>/` (every conversion, by default) and `exports/` (ZIP exports, dated). Set in `setup` (`outputDir`) or `SITE_CONVERTER_OUTPUT`. New `folder` command and menu entries; `edit`/`preview`/`deploy` accept a website name from the folder; the menu lists converted websites to open.
- **Self-managed toolchain:** when the computer's Node.js is older than what the generated sites need (`template/package.json → engines.node`, synced with Astro: `>=22.23.4`), a private Node.js is downloaded once into the tool's folder, verified against nodejs.org's SHA-256 checksums, and used only for building websites (npm and astro). The system Node is never changed. `doctor` lists every Node found and which one builds sites; `doctor --fix` installs the private Node and a browser. Options: `SITE_CONVERTER_NODE` (use this Node), `SITE_CONVERTER_NODE_MIRROR` (offline/company mirror).
- **Deep crawl:** breadth-first through every internal link on every page (menu, content, footer, submenus) at any depth; every page is screenshotted on desktop and mobile (no more 3-post sample) and compared with its rebuilt version. `maxPages` defaults to 150 (0 = all, up to 2000), new `maxDepth` / `--max-depth`. Server redirects are recorded and kept in `_redirects` / `vercel.json`.
- **Knowledge tree** (`.site-converter/site-graph.json`): pages, links between them with their area (nav, content, footer), click depth, inbound/outbound counts, URL hierarchy, orphans, pages deeper than 3 clicks, redirects, outbound domains, menu with submenus. Shown as a tree in the report; given to the analyzer (structure) and page designer (each page's links and anchors); menu and footer links proposed by the AI are checked against it; after the build, `linkParity` reports how many original links the new site kept.
- **One-page sites:** detected (legal pages don't count); menu anchors are mapped to the matching sections (or placed before the right block inside a long section); element ids in content are kept; the audit flags `#links` that land nowhere.
- **Legal texts word for word:** legal pages detected in 8 languages (terms, privacy, imprint, cookies, withdrawal, disclaimer, consumer, accessibility) always use their exact HTML (hidden/collapsed parts included), never AI design; legal footer lines (copyright, company form, CUI/J-number, VAT, HRB, ANPC…) and legal badges (ANPC SAL/SOL) are kept verbatim in `site.json → footer.legal / footer.badges`; saved to `.site-converter/legal.json` and `legal/*.txt`; given to the analyzer as the source of business facts; protected from chat edits unless explicitly asked; verified sentence by sentence after every build.
- **Notes for a lawyer** (texts are never changed): links to the EU ODR platform (closed 20 July 2025), Romanian SOL references (ANPC order 270/2026), privacy policy mentioning trackers the new site no longer uses or missing embedded services it does use, missing privacy policy.
- **Responsiveness checks:** every page at 320 px (WCAG 1.4.10 reflow) and representative pages at 320/390/768/1024 px: horizontal overflow (offending elements listed), tap targets under 24×24 px with the spacing and inline exceptions (WCAG 2.5.8), viewport meta (zoom not blocked), small text (advisory), and the original's mobile view by the same rules plus text hidden on mobile (Google mobile-first indexing).
- Blog posts link to their category pages and to the previous/next post, and list more posts (internal links, translated).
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
- WordPress API requests are retried on timeouts, 429 and 5xx; a failed API call can no longer mark the homepage as failed in the site map.
- Menu links proposed by the AI that point to pages or anchors the site doesn't have are dropped (falls back to the original menu).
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

# Changelog

All notable changes are documented here. Format: [Keep a Changelog](https://keepachangelog.com/), versions: [SemVer](https://semver.org/).

## [Unreleased]

### Added
- Extension points with registries: AI providers (`src/ai/providers/`), platform sources (`src/sources/`), section types (`src/sections/`), deploy targets (`src/deploy/targets/`). All are also available at runtime through the library API.
- UI-free engine `convertSite()` with typed progress events, and a public programmatic API with type declarations.
- `Prompter` interface so engine code never depends on the terminal UI (ready for a desktop app).
- Config validation (zod) with versioning; invalid fields fall back to defaults.
- `SiteConverterError` with error codes and hints.
- Unit tests (Vitest), Biome lint/format, e2e script, VS Code setup, Dependabot, CI with lint/typecheck/test/build on Windows, macOS and Linux.
- Contributor guide, security policy, issue and PR templates.

### Changed
- Template sections are auto-registered from `template/src/components/sections/*.astro`; shared parts moved to `components/parts/`.
- AI section catalog and validation are generated from the section registry.
- `matchTarget` (visual match target for AI fix rounds) is now a setting.

## [0.1.0] - 2026-12-15

### Added
- First prototype: interactive CLI, capture (WordPress REST + browser crawl), screenshot-guided AI rebuild on an Astro base template, compare/fix loop, report, chat edits with undo, deploy to GitHub Pages / Vercel / ZIP, portable bundles.

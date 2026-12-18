# Contributing to Site Converter

Thanks for helping! This guide gets you from clone to pull request, and shows how to extend the tool.

## Setup

```bash
git clone https://github.com/Radulepy/site-converter.git
cd site-converter
nvm use            # Node 22 (see .nvmrc): 22.12+ runs the tool, 22.18+ builds and tests it
npm install
npm run dev        # interactive menu, runs TypeScript directly (tsx)
```

Useful scripts:

| Script | What it does |
|---|---|
| `npm run dev -- convert <url> --provider mock` | Convert without AI (free, fast) |
| `npm test` / `npm run test:watch` | Unit tests (Vitest) |
| `npm run lint` / `npm run format` | Biome lint / auto-fix + format |
| `npm run typecheck` | TypeScript (strict) |
| `npm run build` | CLI + library + type declarations into `dist/` |
| `npm run test:e2e` | Full conversion of `E2E_URL` (see `scripts/e2e.mjs`) |
| `npm run bundle` | Portable bundle for your OS (`release/`) |

VS Code: install the recommended extensions; `.vscode/launch.json` has debug configs for the CLI.

### Testing without API keys

- `--provider mock`: the rules engine builds pages (no AI).
- `node test/fake-llm.mjs 11999`: a fake OpenAI-compatible model. Configure provider `local` with `baseURL: http://127.0.0.1:11999/v1` to exercise the whole AI path (requests, images, JSON validation, fix rounds, edits, cost tracking).
- `SITE_CONVERTER_IGNORE_SYSTEM_NODE=1` + `SITE_CONVERTER_NODE_MIRROR=http://…` test the private Node download against a local mirror (folder with `index.json` and `vX.Y.Z/` archives + `SHASUMS256.txt`); `SITE_CONVERTER_NODE=/path/to/node` forces a Node for site builds.
- `SITE_CONVERTER_HOME=/tmp/sc` keeps your real settings untouched; `SITE_CONVERTER_BROWSER=/path/to/chrome` picks a browser; `SITE_CONVERTER_MATCH_TARGET=99` forces AI fix rounds.

A local WordPress for testing: any WordPress install works (Docker `wordpress` image, LocalWP, or WordPress Playground).

## Project layout

```
src/
  cli/            terminal UI only (commander + @clack/prompts). No business logic.
  core/           UI-free engine: config, project, browser, convertSite(), errors, Prompter interface
  capture/        crawl, in-page extractor, screenshots, media download
  sources/        platform adapters (WordPress REST, …)             ← extension point
  ai/             AI client, cost tracking, cache, provider registry, model routing  ← extension point
  agents/         agent loader (project → custom → user → built-in overrides)
  sections/       section types: schema + AI description              ← extension point
  generate/       pipeline, prompts, rules engine, compose, build, report
  edit/           chat edits, versions, undo
  deploy/         deploy targets (GitHub Pages, Vercel, ZIP)          ← extension point
  index.ts        public programmatic API
agents/           AI agent files: prompt + settings per agent      ← extension point
template/         the Astro base template copied into every generated site
test/unit/        Vitest tests        test/fake-llm.mjs   fake AI server
```

Rule of thumb: **`core`, `capture`, `generate`, `edit`, `deploy`, `sources`, `sections`, `ai` must never import from `cli`.** Anything interactive goes through the `Prompter` interface (`src/core/prompter.ts`), so a desktop app can reuse the engine.

## Extending

### Add an AI provider
1. Create `src/ai/providers/<id>.ts` exporting a `ProviderDefinition` (see `src/ai/types.ts`). Most providers are 10 lines with a Vercel AI SDK adapter; OpenAI-compatible APIs can reuse `@ai-sdk/openai-compatible`.
2. Add it to `src/ai/providers/index.ts`.
3. Only list `prices` you have verified (with a source comment). Unknown prices simply show tokens.

### Add a section type
1. Define it in `src/sections/builtin.ts` with `defineSection(type, doc, fields)`. The `doc` line is what the AI reads.
2. Create `template/src/components/sections/<Type>.astro` (file name = type, case-insensitive). It receives the section object as `s`. Use the parts in `template/src/components/parts/`.
3. A test checks that every section has a component.

### Add a deploy target (Netlify, Cloudflare Pages, FTP…)
1. Create `src/deploy/targets/<id>.ts` exporting a `DeployTarget` (`src/deploy/types.ts`). Ask questions only through `ctx.ui`.
2. Add it to `src/deploy/targets/index.ts`.

### Add a platform adapter (Ghost, Squarespace, Webflow…)
1. Create `src/sources/<id>.ts` exporting a `SourceAdapter` (`src/sources/types.ts`): `detect()` must be cheap; `read()` must never throw for one bad item, so report it in `skipped`.
2. Register it in `src/sources/index.ts`.

### Plugins (no fork needed)
Everything above can also be registered at runtime through the library API:
```ts
import { registerProvider, registerDeployTarget, registerSource, registerSection, convertSite } from "site-converter";
```

### AI agents (prompts and model settings)
Each agent is one file in `agents/` (`analyzer.md`, `page-designer.md`, `page-fixer.md`, `site-editor.md`): settings between `---` lines, then the prompt. Shared text lives in `agents/partials/` and is included with `{{> name}}`; `{{> sections}}` inserts the section catalog. The same prompt is used for every provider. If you change one, run a before/after conversion on a few sites and include the match scores and cost in your PR. Users customise agents without forking: `site-converter agents` (guide: [docs/AI-AGENTS.md](docs/AI-AGENTS.md)).

### Working with coding agents
[AGENTS.md](AGENTS.md) is the single instruction file for Claude Code, Codex, Cursor, Copilot and Gemini CLI. Edit only AGENTS.md, then run `npm run agents:sync` to regenerate `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md` and `.cursor/rules/site-converter.mdc` (CI runs `npm run agents:check`). Claude Code also gets `.claude/settings.json` (safe commands pre-approved) and skills in `.claude/skills/`. The template has its own `AGENTS.md` set, for people editing their generated website with an agent.

## Pull requests

- Branch from `main`; keep PRs focused.
- Commit messages: [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).
- Before pushing: `npm run lint && npm run typecheck && npm test` (and `npm run agents:sync` if you changed AGENTS.md).
- Add or update tests for behaviour changes. UI-only changes: include a screenshot or terminal recording.
- Update `CHANGELOG.md` under "Unreleased".

## Releasing (maintainers)

1. Update the version in `package.json` and move "Unreleased" in `CHANGELOG.md` to the new version.
2. `git tag vX.Y.Z && git push --tags`: GitHub Actions builds Windows/macOS/Linux bundles and creates the release.
3. `npm publish` (runs typecheck, tests and build first).

## Renaming the product

The name lives in `src/brand.ts`. Run `npm run rename -- <new-slug> "<New Name>"`: it updates every file that mentions the product (except CHANGELOG history) and regenerates the agent instruction files. Then rename the GitHub repository.

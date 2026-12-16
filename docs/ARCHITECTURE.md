# Architecture

Site Converter is a Node.js CLI (TypeScript) that turns an existing website into a static Astro site. Users never need to know Astro: they get a folder, a preview, and one-click deploys.

## Pipeline

| Step | Module | AI? | Notes |
|---|---|---|---|
| 1. Settings | `src/cli/commands/setup.ts`, `src/core/config.ts` (zod-validated) | – | Provider, model, key (config file `0600` or env vars), cost cap |
| 2. Capture | `src/capture/*`, `src/sources/*` | – | Platform adapters (WordPress REST), sitemaps, breadth-first deep crawl of every link at any depth (`index.ts`), in-page extractor with all links, anchors, menu tree and exact footer (`extract.ts`), the original's mobile checks (`responsive.ts`) |
| 2b. Knowledge tree & legal | `src/capture/graph.ts`, `src/capture/legal.ts` | – | Site graph (pages, links, depth, orphans, redirects) → `site-graph.json`; exact legal texts → `legal.json` |
| 3. Assets | `src/capture/media.ts`, `src/generate/compose.ts`, `optimize.ts` | – | Images → `public/media` (resized, recompressed, EXIF/GPS stripped), used fonts → `public/fonts`, redirects for old URLs |
| 4. Analysis | `src/generate/pipeline.ts` + `agents/analyzer.md` | ✓ (1 call) | Brand name, business info, clean nav/footer, theme colours (text contrast fixed to WCAG AA) |
| 5. Page design | `pipeline.ts` + `agents/page-designer.md` + `spec.ts` | ✓ (1 call per key page) | Screenshots + content blocks → section spec with `{{blockId}}` references |
| 6. Content fill | `compose.ts`, `content.ts` | – | References resolved to exact text/images; WordPress HTML cleaned for posts/pages |
| 7. Build | `src/generate/build.ts` | – | `npm install` (background) + `astro build` |
| 8. Compare & fix | `pipeline.ts`, `src/core/image.ts`, `agents/page-fixer.md` | ✓ (capped rounds) | Screenshot new pages, similarity score, page weight, AI fix rounds, best version kept |
| 9. Checks & report | `src/generate/audit.ts`, `checks.ts`, `report.ts` | – | SEO, broken links and #anchors; legal texts verified sentence by sentence; links kept vs the knowledge tree; responsive run at 320/390/768/1024 px; `report.html` with the tree, legal table, mobile table, every page side by side |
| 10. Review & edit | `src/cli/commands/review.ts`, `src/edit/edit.ts`, `agents/site-editor.md` | ✓ (per edit) | Live-reload preview, chat edits, git-based versions + undo |
| 11. Deploy | `src/deploy/targets/*` | – | GitHub Pages (repo + Actions + Pages API), Vercel (file upload API), ZIP |

## Layers

```
cli/  (terminal UI: commander, @clack/prompts, spinners)
  │   implements Prompter, renders ConversionEvents
  ▼
core/convert.ts  convertSite(options) → events → result         ← also the public API (src/index.ts)
  │
  ├─ sources/   SourceAdapter registry   (WordPress REST, …)
  ├─ capture/   crawler, extractor, screenshots, media
  ├─ ai/        ProviderDefinition registry + AIClient (cost cap, ledger, JSON validation)
  ├─ sections/  SectionDefinition registry → zod validation + AI catalog
  ├─ generate/  pipeline, prompts, rules engine, compose, build, compare, report
  ├─ edit/      chat edits, versions (git), undo
  └─ deploy/    DeployTarget registry (GitHub Pages, Vercel, ZIP)
```

Engine modules never import `cli/`. Interactive needs (tokens, repo names) go through `Prompter`.

## Extension points

| Extension | Interface | Built-ins | Register |
|---|---|---|---|
| AI agent (prompt + model) | Markdown file with front-matter (`src/agents/index.ts`) | analyzer, page-designer, page-fixer, site-editor | `agents/<id>.md`, or overrides: project, `$SITE_CONVERTER_AGENTS_DIR`, user folder |
| AI provider | `ProviderDefinition` (`src/ai/types.ts`) | anthropic, openai, google, xai, local, mock | `src/ai/providers/index.ts` or `registerProvider()` |
| Platform source | `SourceAdapter` (`src/sources/types.ts`) | wordpress | `src/sources/index.ts` or `registerSource()` |
| Section type | `defineSection()` (`src/sections/define.ts`) + `template/src/components/sections/<Type>.astro` | 15 types | `src/sections/builtin.ts` or `registerSection()` |
| Deploy target | `DeployTarget` (`src/deploy/types.ts`) | github, vercel, zip | `src/deploy/targets/index.ts` or `registerDeployTarget()` |

## Key decisions

- **AI designs layouts, never content.** The model picks from ~15 section types and references captured blocks (`{{p0.b3}}`). Code inserts the exact text and images. This keeps output faithful, cheap, and verifiable ("content kept %").
- **Legal texts are copied, never designed:** legal pages bypass AI design, legal footer lines are verbatim, chat edits can't change them unless asked, and the build is verified against `legal.json`.
- **The knowledge tree checks the AI:** menu and footer links must point to existing pages/anchors; link parity is measured after the build.
- **Prompts are files, shared by all providers** (`agents/*.md`); only the model adapter differs (`src/ai/providers/`, Vercel AI SDK). Each agent can be routed to its own provider and model; the estimate prices each agent separately.
- **Untrusted input everywhere:** captured content and AI answers pass through `src/core/safety.ts` and `cleanHtml`/`sanitizeSpec` before they reach a site; every prompt ends with a prompt-injection guard.
- **Privacy by default in generated sites:** click-to-load embeds, no third-party fonts, trackers reported but not copied, cookieless analytics kept.
- **Mock provider ("No AI")** uses `src/generate/rules.ts`, which is also the fallback whenever an AI answer can't be used.
- **Posts and standard WordPress pages** use their own HTML (cleaned) with a WordPress-blocks compatibility stylesheet. Only key/unique pages get screenshot-guided AI design.
- **Robustness:** every network body is fully read (avoids an undici crash on malformed servers); private/401 items are skipped and reported; a failed page never stops the run.
- **Cost control:** estimate before running, hard cap per site (`CostCapError`), ledger in `.site-converter/cost.json`, answer cache in `.site-converter/ai-cache/`, `--resume` from the saved capture.
- **Single brand constant:** `src/brand.ts` (+ `scripts/rename.mjs`).

## Generated project

```
<project>/
  src/data/site.json          global data + theme
  src/data/pages/<id>.json    one per URL (sections or html)
  src/components/sections/    Hero, RichText, Features, MediaText, Gallery, Cards, Pricing, Faq, Testimonials, Stats, Cta, Contact, Map, PostList, Html
  src/layouts/Base.astro      SEO head, JSON-LD, header, footer (+ credit line)
  public/media, public/fonts
  .site-converter/            capture.json, screenshots, AI logs, cost ledger, report (git-ignored)
```

## Distribution

- npm package (`npx site-converter`).
- Portable bundles per OS (`scripts/bundle.mjs`, `.github/workflows/release.yml`): official Node runtime (includes npm, needed to build sites) + app + launchers (`Site Converter.cmd` / `.command`). Code signing planned.

## Testing

- `test/fake-llm.mjs`: OpenAI-compatible fake model for exercising the AI path without keys (`provider: local`).
- `SITE_CONVERTER_MATCH_TARGET=99` forces fix rounds.
- `SITE_CONVERTER_BROWSER=/path/to/chrome` picks a browser.

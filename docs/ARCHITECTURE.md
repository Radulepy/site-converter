# Architecture

Site Converter is a Node.js CLI (TypeScript) that turns an existing website into a static Astro site. Users never need to know Astro: they get a folder, a preview, and one-click deploys.

## Pipeline

| Step | Module | AI? | Notes |
|---|---|---|---|
| 1. Settings | `src/commands/setup.ts`, `src/core/config.ts` | – | Provider, model, key (config file `0600` or env vars), cost cap |
| 2. Capture | `src/capture/*` | – | WordPress REST API (`wp.ts`), sitemaps + links (`net.ts`), Playwright pages (`index.ts`), in-page extractor (`extract.ts`) |
| 3. Assets | `src/capture/media.ts`, `src/generate/compose.ts` | – | Images → `public/media`, used fonts → `public/fonts` |
| 4. Analysis | `src/generate/pipeline.ts` | ✓ (1 call) | Brand name, business info, clean nav/footer, theme colours |
| 5. Page design | `pipeline.ts` + `prompts.ts` + `spec.ts` | ✓ (1 call per key page) | Screenshots + content blocks → section spec with `{{blockId}}` references |
| 6. Content fill | `compose.ts`, `content.ts` | – | References resolved to exact text/images; WordPress HTML cleaned for posts/pages |
| 7. Build | `src/generate/build.ts` | – | `npm install` (background) + `astro build` |
| 8. Compare & fix | `pipeline.ts`, `src/core/image.ts` | ✓ (capped rounds) | Screenshot new pages, similarity score, AI fix rounds, best version kept |
| 9. Report | `src/generate/report.ts` | – | `report.html` with scores, warnings, side-by-side screenshots |
| 10. Review & edit | `src/commands/review.ts`, `src/edit/edit.ts` | ✓ (per edit) | Live-reload preview, chat edits, git-based versions + undo |
| 11. Deploy | `src/deploy/*` | – | GitHub Pages (repo + Actions + Pages API), Vercel (file upload API), ZIP |

## Key decisions

- **AI designs layouts, never content.** The model picks from ~15 section types and references captured blocks (`{{p0.b3}}`). Code inserts the exact text and images. This keeps output faithful, cheap, and verifiable ("content kept %").
- **One shared system prompt for all providers** (`src/generate/prompts.ts`); only the model adapter differs (`src/ai/providers.ts`, Vercel AI SDK).
- **Mock provider ("No AI")** uses `src/generate/rules.ts`, which is also the fallback whenever an AI answer can't be used.
- **Posts and standard WordPress pages** use their own HTML (cleaned) with a WordPress-blocks compatibility stylesheet. Only key/unique pages get screenshot-guided AI design.
- **Robustness:** every network body is fully read (avoids an undici crash on malformed servers); private/401 items are skipped and reported; a failed page never stops the run.
- **Cost control:** estimate before running, hard cap per site (`CostCapError`), ledger in `.site-converter/cost.json`.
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

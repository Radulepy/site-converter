<!-- Same as AGENTS.md, for tools that don't read AGENTS.md. If you change AGENTS.md, update this copy too. -->

# AGENTS.md: this website

Instructions for AI coding agents (Claude Code, Codex, Cursor, Copilot, Gemini CLI…) editing this website.
It is a static website built with Astro. All content is data (JSON); the layout comes from reusable section components.

## Commands

| Task | Command |
|---|---|
| Install | `npm install` |
| Live preview while editing | `npm run dev` |
| Build the site (output in `dist/`) | `npm run build` |
| Preview the build | `npm run preview` |

Always run `npm run build` after a change and fix any error before you finish.

## Where the content is

| Path | What it holds |
|---|---|
| `src/data/site.json` | Site name, language, menu (`nav`), footer, business details, theme (colours, fonts, radius, `customCss`), form endpoint, analytics, credit line |
| `src/data/pages/*.json` | One file per page: `path` (URL), `title`, `description` (SEO), `sections` (list) or `html` |
| `src/components/sections/*.astro` | One component per section type: hero, richtext, features, mediaText, gallery, cards, pricing, faq, testimonials, stats, cta, contact, map, postList, html |
| `public/media/` | Images (keep file names: pages reference them as `/media/<file>`) |
| `public/fonts/` | Self-hosted fonts |
| `src/styles/global.css` | Base styles using CSS variables (`--c-primary`, `--c-bg`, `--f-body`…) |

## Rules

1. **Prefer editing JSON over components.** To change a text, an image or the order of sections, edit `src/data/pages/<page>.json`. To change colours or fonts for the whole site, edit `theme` in `src/data/site.json`.
2. **Keep every page's `path` unchanged.** The URLs match the original site so Google rankings and existing links keep working. To move a page, add a redirect instead.
3. **New page:** add `src/data/pages/<id>.json` with a unique `id`, a `path` like `/new-page/`, `title`, `description` and `sections`. Add it to `nav` in `site.json` if it belongs in the menu.
4. **New section type:** create `src/components/sections/<Type>.astro` (the file name is the type, case-insensitive). It receives the section object as `s`.
5. **Styles:** use the CSS variables; keep `theme.customCss` and page `pageCss` small. Mobile first: check 390px wide.
6. **Accessibility and SEO:** every image needs a meaningful `alt` (empty only if decorative), one `h1` per page, headings in order, descriptions under 160 characters.
7. **No tracking scripts without consent.** Analytics settings are in `site.json → analytics`; embeds (maps, videos) load only after the visitor clicks.
8. **Forms** are visual only until `site.json → forms.endpoint` is set (Formspree, Web3Forms, Basin, your own backend…).
9. **Legal texts are exact copies of the original.** Pages with `"legal"` in their JSON (terms, privacy policy, Impressum, cookie policy) and `footer.legal` / `footer.badges` in `site.json` must not be rewritten, shortened or translated. Change them only when the owner explicitly asks, and remind them to have legal texts checked by a lawyer.
10. **Menu anchors** (`/#services`) point to a section's `anchor` id; keep ids when moving sections.
11. **Credit line:** "Built with … by KronWeb.ro" can be removed by setting `"credit": false` in `site.json`.
12. **Never commit secrets** (API keys, tokens) to this repository.

## Deploying

`npm run build` creates `dist/`, a folder of static files that works on any host: GitHub Pages, Vercel, Netlify, Cloudflare Pages or plain FTP.

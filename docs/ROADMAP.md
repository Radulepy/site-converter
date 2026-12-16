# Roadmap & improvement backlog

Ordered by impact. Contributions welcome: open an issue before large changes.

## Next (quality of the core promise)
- [ ] **Real-provider benchmarks**: run 10 real sites (Gutenberg, Elementor, Divi, classic themes, a non-WordPress site) with Claude / GPT / Gemini; publish match %, cost and time in the README.
- [ ] **Prompt regression tests**: store captured fixtures (`capture.json` + screenshots) and assert spec validity and content coverage per provider (golden files).
- [ ] **Mobile fidelity**: send mobile slices into fix rounds; score mobile in the "best version" logic.
- [x] **Image optimisation (step 1)**: resize to 1920px, recompress, strip EXIF/GPS (sharp from the generated project).
- [ ] **Image optimisation (step 2)**: responsive `srcset`, AVIF/WebP, `width`/`height` on every image (no layout shift).
- [ ] **Forms backend**: pluggable form handlers (Resend, own endpoint, Formspree, Web3Forms, Netlify/Vercel forms) as a registry like deploy targets.
- [x] **Redirects (step 1)**: old image URLs and `/feed/` → `_redirects` / `vercel.json`.
- [ ] **Redirects (step 2)**: import the WordPress Redirection plugin's rules; meta-refresh pages for GitHub Pages.
- [x] **Deep crawl + knowledge tree**: every link, every page screenshotted, link parity after the build, one-page anchor mapping.
- [x] **Legal texts verbatim** with verification and lawyer notes; **responsive checks** (WCAG 2.2 reflow and target size, mobile parity).
- [ ] **Old `.html` URLs** (static sites): keep `/page.html` addresses exactly instead of `/page.html/`.
- [ ] **Interactive site map** in the report (zoomable graph view next to the tree).
- [ ] **Alt-text agent** (`agents/alt-text.md`): describe images that have no alt text, in the site's language, with a cheap vision model (opt-in, owner reviews).
- [ ] **Consent banner** for sites that must keep Google Analytics / Tag Manager (today they are reported, not copied).
- [ ] **Sync new posts**: `site-converter sync` imports posts published on the old WordPress since the conversion.
- [ ] **Lighthouse in the report**: run Lighthouse on the original and the new homepage (scores side by side).

## Developer experience
- [ ] Split into packages when it grows (`@site-converter/core`, `/cli`, `/template`) with npm workspaces.
- [ ] Plugin loading from config (`plugins: ["site-converter-plugin-netlify"]`).
- [x] `--json` event output for CI and scripts.
- [ ] Structured logging with `--verbose`.
- [ ] Agent prompt A/B runner: convert fixtures with two versions of an agent file and compare scores and cost.
- [ ] MCP server mode (`site-converter mcp`) so coding agents can drive conversions.
- [ ] Docs site with per-platform guides (also SEO for the project).
- [ ] Changesets or release-please for automated changelog + versioning.

## Product
- [ ] Desktop app (Electron) reusing the engine via `Prompter` + `ConversionEvent`; signed installers and auto-update.
- [ ] More platform adapters: Wix (image originals), Squarespace (`?format=json`), Webflow, Ghost, Blogger.
- [ ] Multilingual sites (WPML/Polylang/hreflang). Interface texts exist for 8 languages; more welcome in `template/src/lib/i18n.ts`.
- [ ] Click-to-edit in the preview (select an element → describe the change).
- [ ] Hosting/SaaS option with forms, domains and ownership verification.

## Known limitations
- WooCommerce / shops are skipped.
- Code signing for Windows/macOS bundles is not set up yet (first-run warning).
- Real AI providers are only tested on maintainers' machines (CI uses the rules engine and a fake model).

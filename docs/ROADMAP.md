# Roadmap & improvement backlog

Ordered by impact. Contributions welcome: open an issue before large changes.

## Next (quality of the core promise)
- [ ] **Real-provider benchmarks**: run 10 real sites (Gutenberg, Elementor, Divi, classic themes, a non-WordPress site) with Claude / GPT / Gemini; publish match %, cost and time in the README.
- [ ] **Prompt regression tests**: store captured fixtures (`capture.json` + screenshots) and assert spec validity and content coverage per provider (golden files).
- [ ] **Mobile fidelity**: send mobile slices into fix rounds; score mobile in the "best version" logic.
- [ ] **Image optimisation**: responsive `srcset`, AVIF/WebP via Astro assets; lazy-load below the fold.
- [ ] **Forms backend**: pluggable form handlers (Resend, own endpoint, Formspree, Web3Forms, Netlify/Vercel forms) as a registry like deploy targets.
- [ ] **Redirect map**: capture WordPress redirects (Redirection plugin CSV import) and emit `_redirects` / `vercel.json`.

## Developer experience
- [ ] Split into packages when it grows (`@site-converter/core`, `/cli`, `/template`) with npm workspaces.
- [ ] Plugin loading from config (`plugins: ["site-converter-plugin-netlify"]`).
- [ ] Structured logging with `--verbose` / `--json` output for CI and AI agents.
- [ ] MCP server mode (`site-converter mcp`) so coding agents can drive conversions.
- [ ] Docs site with per-platform guides (also SEO for the project).
- [ ] Changesets or release-please for automated changelog + versioning.

## Product
- [ ] Desktop app (Electron) reusing the engine via `Prompter` + `ConversionEvent`; signed installers and auto-update.
- [ ] More platform adapters: Wix (image originals), Squarespace (`?format=json`), Webflow, Ghost, Blogger.
- [ ] Multilingual sites (WPML/Polylang/hreflang).
- [ ] Click-to-edit in the preview (select an element → describe the change).
- [ ] Hosting/SaaS option with forms, domains and ownership verification.

## Known limitations
- WooCommerce / shops are skipped.
- Code signing for Windows/macOS bundles is not set up yet (first-run warning).
- Real AI providers are only tested on maintainers' machines (CI uses the rules engine and a fake model).

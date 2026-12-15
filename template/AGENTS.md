# Notes for AI coding agents

- Content lives in JSON: `src/data/site.json` (global) and `src/data/pages/*.json` (one per URL). Prefer editing JSON over .astro files.
- Section types: hero, richtext, features, mediaText, gallery, cards, pricing, faq, testimonials, stats, cta, contact, map, postList, html. See `src/components/sections/`.
- Theme: `site.json → theme` (colors, fonts, radius, maxWidth, customCss). Keep `customCss` small.
- Keep URLs (`path`) unchanged: they match the original site for SEO.
- Forms are UI-only until `site.json → forms.endpoint` is set.

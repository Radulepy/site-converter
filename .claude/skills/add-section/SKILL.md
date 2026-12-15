---
name: add-section
description: Add a new section type (layout block) that the AI can use when rebuilding pages, e.g. timeline, team, logos, video, before/after. Use when converted pages need a layout the 15 built-in sections can't reproduce.
argument-hint: "[section type, e.g. timeline]"
---

Add the section type $ARGUMENTS.

1. Read `src/sections/define.ts` and `src/sections/builtin.ts` to see how sections are declared (zod fields + one-line `doc` that the AI reads in its catalog).
2. Declare it with `defineSection(type, doc, fields)` in `src/sections/builtin.ts`. Write the `doc` for the AI: when to choose this section and what each field is. Image fields hold `{{blockId}}` references or `/media/...` paths; text fields hold block references, never invented copy.
3. Create `template/src/components/sections/<Type>.astro` (file name = type, case-insensitive). It receives the section as `s`. Reuse `template/src/components/parts/` (`Wrap`, `Head`, `Buttons`). Mobile first; use CSS variables (`--c-*`, `--f-*`); images with `loading="lazy"` and `alt`.
4. If HTML fields are rendered with `set:html`, make sure the field name is in `HTML_FIELDS` (`src/core/safety.ts`) so it gets sanitized.
5. Optional: teach the no-AI rules engine (`src/generate/rules.ts`) to produce it.
6. `npm run lint && npm run typecheck && npm test` (a test checks every section has a component), then build the template once: `cd template && npm install && npm run build`.

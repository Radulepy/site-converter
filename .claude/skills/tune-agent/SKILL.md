---
name: tune-agent
description: Improve one of the AI agents (analyzer, page-designer, page-fixer, site-editor) by editing its prompt or settings in agents/*.md and measuring the effect on visual match scores. Use when converted pages look wrong in a repeatable way or AI costs are too high.
argument-hint: "[agent id] [problem]"
---

Tune the agent and problem described in: $ARGUMENTS

1. Read `agents/README.md` and the agent file `agents/<id>.md` (front-matter = settings, body = prompt; `{{> sections}}` and `{{> content-rules}}` are includes).
2. Get a baseline: run a conversion of a site the user owns (`npm run dev -- convert <url> -o /tmp/before --no-review -y`) and note the scores in `/tmp/before/.site-converter/report.html` and the cost in `.site-converter/cost.json`.
3. Change as little as possible: one rule, one example, or one setting (`model`, `temperature`, `maxImages`, `maxOutputTokens`). Keep the CONTENT RULES intact: the AI must reference blocks, never write content.
4. Convert again into a new folder and compare desktop/mobile/content scores and cost per page. Repeat on at least two different sites before keeping a prompt change.
5. Report the before/after table in the PR description and add a line to CHANGELOG.md.

Tip: to try a change without touching the built-in file, put your copy in `$SITE_CONVERTER_AGENTS_DIR/<id>.md` or use `site-converter agents edit <id>`.

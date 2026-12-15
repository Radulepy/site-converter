---
name: e2e
description: Run a full end-to-end conversion test (capture, build, visual comparison) against a website, with no AI, the fake AI server, or a real provider. Use to verify changes to capture, rules, agents, sections or the template.
argument-hint: "[url] [mock|local|anthropic|openai|google|xai]"
---

Run an end-to-end conversion with: $ARGUMENTS (defaults: the URL the user gives, provider `mock`).

1. `npm run build`.
2. Use a throwaway settings folder so the user's real config is untouched: `export SITE_CONVERTER_HOME=$(mktemp -d)`.
3. For the fake AI path: start `node test/fake-llm.mjs 11999` in the background and write `$SITE_CONVERTER_HOME/config.json` with provider `local`, model `fake-vision`, baseURL `http://127.0.0.1:11999/v1`.
4. Run `E2E_URL=<url> E2E_PROVIDER=<provider> npm run test:e2e`. It asserts that the build has the pages, JSON-LD, the credit line, at least 80% of content kept and a minimum desktop match.
5. Report the per-page scores and cost from the output. If it fails, open `<out>/.site-converter/report.html` and `ai-log/` to see why.

Only convert sites the user owns or has permission to copy.

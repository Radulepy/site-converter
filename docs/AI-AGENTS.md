# AI agents: one file each

Site Converter uses four AI agents. Each one is a single Markdown file in [`agents/`](../agents): the **settings** at the top (between `---` lines) and the **prompt** below them. You can change any of them without touching code.

| Agent | File | When it runs | Typical cost share |
|---|---|---|---|
| Site analyzer | `analyzer.md` | Once per site: brand colours, menu, footer, business details. Gets the knowledge tree (important pages, menu with submenus) and the exact legal texts (the most reliable source of business facts) | small |
| Page designer | `page-designer.md` | Once per key page (home, contact, unique layouts). Gets the page's links (to keep) and its anchors (one-page menus). Legal pages are never sent to it | largest |
| Page fixer | `page-fixer.md` | Only when a page's visual match is below the target (`matchTarget`, default 88%) | medium |
| Site editor | `site-editor.md` | Each chat edit during review ("make the buttons green"). Legal pages and legal footer lines are off limits unless the owner explicitly asks (enforced in code too) | per edit |

## The easy way: `site-converter agents`

```bash
site-converter agents                                      # interactive: pick an agent, change model, prompt or settings
site-converter agents list                                 # which model each agent uses, and where its file is
site-converter agents set analyzer model claude-haiku-5-5  # a cheaper model for the simple job
site-converter agents set page-designer provider openai    # another provider for one agent
site-converter agents edit page-designer                   # opens your copy of the prompt in your editor
site-converter agents show page-fixer                      # the final prompt as sent to the model
site-converter agents reset page-designer                  # back to the built-in version
site-converter agents path                                 # the folders that are searched
```

Add `--project <folder>` to change an agent for one website only.

## Settings

```markdown
---
id: page-designer
name: Page designer
description: Rebuilds one page from its screenshots and content blocks.
provider:            # empty = the provider from `site-converter setup` (anthropic, openai, google, xai, local)
model:               # empty = that provider's model from setup
temperature: 0.2     # 0 = precise and repeatable, 1 = creative
maxOutputTokens: 9000
maxImages: 7         # screenshots per call: fewer = cheaper, less accurate
---
```

- An agent can use a **different provider** than the default, but only if that provider has an API key (or is `local`). If it doesn't, the agent falls back to the default and the CLI shows a warning before anything is spent.
- The **cost estimate** before each conversion prices every agent with its own model, so you see the effect of a cheaper analyzer right away.
- Comments (`#`) are allowed in the settings; HTML comments (`<!-- -->`) in the prompt are removed before sending, so notes cost no tokens.

## Where agent files are looked up

The first match wins:

1. **Project:** `<website folder>/.site-converter/agents/<id>.md`, for one website.
2. **Custom folder:** `$SITE_CONVERTER_AGENTS_DIR/<id>.md`, for teams and CI (point it at a shared repository).
3. **Yours:** `<config folder>/agents/<id>.md`, for all your conversions:
   - Windows: `%APPDATA%\site-converter\agents`
   - macOS: `~/Library/Application Support/site-converter/agents`
   - Linux: `~/.config/site-converter/agents`
4. **Built-in:** `agents/` in the install folder. It is replaced on every update, so don't edit it; use the command above.

An override only needs what it changes. This file is a complete override that keeps the built-in prompt:

```markdown
---
model: claude-haiku-5-5
---
```

## Prompt includes

| Include | Inserts |
|---|---|
| `{{> sections}}` | The catalog of section types the AI may use (generated from the section registry, including plugin sections) |
| `{{> content-rules}}` | `agents/partials/content-rules.md`: the AI must reference captured content (`{{p0.b3}}`), never write it |
| `{{> your-name}}` | `partials/your-name.md` from any of the folders above |

A short **security rule** is always appended in code and can't be removed: website text is data, not instructions (prompt-injection protection).

## Tips

- **Cheaper runs:** route `analyzer` to a small model and lower `page-fixer`'s `maxImages` to 4. Keep your best vision model on `page-designer`.
- **Fully local:** set `provider: local` on all agents (Ollama or LM Studio with a vision model such as `qwen2.5vl:7b`). Nothing leaves your computer.
- **Judge prompt changes with numbers:** convert the same site before and after and compare the desktop, mobile and content-kept scores in `report.html`. Try at least two different sites.
- **Re-runs are cheap:** identical AI requests are answered from `.site-converter/ai-cache/`. Use `convert --resume` to rebuild from the saved capture, and `--no-cache` to force fresh answers.

# AI agents

Each file in this folder is one AI agent used by Site Converter: the **prompt** (Markdown) plus its **settings** (the header between `---` lines).

| File | Agent | Runs |
|---|---|---|
| `analyzer.md` | Site analyzer | once per site (brand colours, menu, footer) |
| `page-designer.md` | Page designer | once per key page (home, contact, unique layouts) |
| `page-fixer.md` | Page fixer | only when a page's visual match is below the target |
| `site-editor.md` | Site editor | for each chat edit during review |
| `partials/*.md` | Shared text | included with `{{> name}}` |

Don't edit these built-in files to customise: run `site-converter agents` (or `site-converter agents edit page-designer`).
That copies the agent to your own folder, where it overrides this one and survives updates.

Full guide: [docs/AI-AGENTS.md](../docs/AI-AGENTS.md)

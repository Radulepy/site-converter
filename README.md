# Site Converter: WordPress to Static Website Converter with AI

**Turn any website (WordPress, Elementor, Divi, Wix, Squarespace, Webflow…) into a fast, responsive, SEO-ready static site that looks like the original.** Site Converter captures your site, takes screenshots, and lets an AI (Claude, GPT, Gemini, Grok or a local model) rebuild every page on a clean, modern template. Review it in your browser, ask for changes in plain language, then deploy to **GitHub Pages** or **Vercel** in one step.

Free and open source (MIT). Runs on your own computer: **Windows, macOS and Linux**. Made by [KronWeb.ro](https://kronweb.ro).

```bash
npx site-converter convert https://your-website.com
```

> Status: early preview (v0.1). Feedback and issues welcome.

---

## Why convert WordPress to a static site?

| | WordPress / page builder | Static site from Site Converter |
|---|---|---|
| Speed | Often 2–6 s, heavy CSS/JS | Plain HTML, inlined CSS, typically 95–100 Lighthouse performance |
| Security | Plugins, logins, updates | Nothing to hack: no database, no admin, no PHP |
| Hosting cost | PHP hosting | Free (GitHub Pages, Vercel, Netlify, Cloudflare) |
| Maintenance | Constant updates | None |
| SEO | Depends on plugins | Built in: meta tags, Open Graph, JSON-LD, sitemap, robots.txt, canonical URLs |
| AI search (GEO) | Rarely | `llms.txt`, structured data, clean headings |

## Features

- **Works on any website:** WordPress first (reads the REST API for exact content, posts, categories, SEO meta), plus any other site through a real browser crawl.
- **Scans the whole site, as deep as it goes:** a breadth-first crawl follows every internal link on every page (menus, content, footer) at any depth, screenshots every page on desktop and mobile, and compares every rebuilt page with its original.
- **Knowledge tree:** a map of how the pages link to each other: click depth from the homepage, which pages are in the menu or footer, orphan pages, redirects. The AI gets it as context, the menu it proposes is checked against it, and after the build the report shows how many of the original links the new site kept (99% on our test site). One-page sites get their menu anchors mapped to the right sections.
- **Looks like the original:** an AI designs each key page from **screenshots** (desktop and mobile) and the page's real content, then compares the result with the original and fixes differences (with a measured match score).
- **Never invents content:** the AI references the captured text and images; code copies them exactly. Blog posts are imported directly, so a 500-post blog costs the same as a 5-post blog.
- **Cheap:** typical sites cost about **$1–3** in AI usage. You see an estimate first and set a spending cap (default $5).
- **Your choice of AI:** Anthropic Claude, OpenAI GPT, Google Gemini, xAI Grok, or **local models** (Ollama, LM Studio). Or "No AI" rule-based mode for free.
- **Configurable AI agents:** each of the four agents (analyzer, page designer, page fixer, site editor) is one Markdown file with its prompt and model settings. Give the simple jobs a cheap model and the design job your best one: `site-converter agents`. See [docs/AI-AGENTS.md](docs/AI-AGENTS.md).
- **Re-runs cost almost nothing:** identical AI requests are cached, and `--resume` rebuilds from the saved capture without crawling again.
- **Edit by chatting:** "make the header dark blue", "add a FAQ about prices": the preview reloads, every change is saved, and **undo** always works.
- **SEO + GEO ready template:** responsive, accessible, structured data (Organization/LocalBusiness, WebPage, BlogPosting, BreadcrumbList, FAQPage), sitemap, `llms.txt`.
- **Keeps your URLs** so search rankings carry over.
- **Measurably faster:** images are resized and recompressed (camera and GPS data removed), and the report shows each key page's download size, requests and third-party domains before and after (on our WordPress test site the homepage went from 334 KB to 71 KB, −79%).
- **Legal texts word for word:** terms and conditions, privacy policy, Impressum, cookie policy and the footer's legal lines (copyright, company and registration numbers, VAT, the ANPC SAL badge) are copied exactly, never redesigned or rewritten by the AI, protected from chat edits, and verified sentence by sentence after every build. The report adds notes for your lawyer, e.g. links to the closed EU ODR platform or a privacy policy that still mentions Google Analytics.
- **Mobile and tablet checks:** every page is checked at 320, 390, 768 and 1024 px against WCAG 2.2 (no sideways scrolling at 320 px, tap targets of at least 24×24 px), Google's mobile-first indexing (same content on mobile) and the viewport rules, with the original's mobile view as a comparison.
- **GDPR-friendly:** maps and videos load only after a click, YouTube uses its no-cookie player, fonts are self-hosted, and Google Analytics and similar trackers are reported but not copied (cookieless Plausible, Umami and Cloudflare analytics are kept). Legal pages (Impressum, privacy policy, terms) are always migrated and stay in the footer.
- **Speaks the site's language:** buttons, menus, form messages and the 404 page come in the site's language (EN, RO, DE, FR, ES, IT, NL, PT). A wrong WordPress language setting (for example "en-US" on a Romanian site) is detected and corrected.
- **SEO checks and redirects:** every page is checked for title, description, headings and alt text, and internal links that lead nowhere are listed. Old image URLs and `/feed/` redirect to the new ones (Netlify, Cloudflare Pages, Vercel), and an RSS feed is included.
- **Privacy by default:** private posts, drafts and form submissions are never exported.
- **Deploy in one step:** GitHub Pages (repo plus automatic build), Vercel, or a ZIP for any hosting (cPanel/FTP).
- **Robust:** one broken page or private item never stops the run; everything is listed in the report.

## Quick start

### Option 1: download the app (no installs needed)
Download the latest release for your system from **[Releases](https://github.com/Radulepy/site-converter/releases)**, unzip, and double-click:
- Windows: `Site Converter.cmd`
- macOS: `Site Converter.command` (first time: right-click → Open; the app is not signed yet)

### Option 2: from this folder (no installs needed either)
Download the code (**Code → Download ZIP** on GitHub), unzip, and double-click:
- Windows: `Site Converter.cmd`
- macOS: `Site Converter.command` (first time: right-click → Open) · Linux: `./start.sh`

If Node.js is missing or too old, it asks once (*"Download it now? (Y/n)"*), downloads a private copy checked against nodejs.org's fingerprints, gets the tool ready (a few minutes, only the first time) and starts it. Nothing else on the computer changes.

### Option 3: with Node.js already installed
```bash
npx site-converter            # interactive menu
npx site-converter convert https://example.com
```
On a Node.js older than 22.12 it asks the same question, downloads a private copy and restarts itself on it.

The first run asks for your AI provider and API key (stored only on your computer).

**Nothing else to install.** The tool brings what it needs and never changes your system:
- **Node.js for building the websites:** the generated sites need a recent Node (currently `>=22.23.4`). If yours is older, the tool downloads a private copy once (verified with nodejs.org's checksums) and uses it only for building websites, so your own Node version keeps working for your other projects.
- **Browser for screenshots:** Chrome or Edge if installed, otherwise a private Chromium, downloaded once.
- **git** is optional (edit history, GitHub deploy).

`site-converter doctor` shows what was found; `site-converter doctor --fix` installs what is missing.

**Where your websites go:** one dedicated folder, by default in your Documents (change it in `setup`, or with `SITE_CONVERTER_OUTPUT`):
```
Documents/Site Converter/
  websites/<site>/    each converted website: source, built site (dist/), report (.site-converter/report.html)
  exports/            ZIP exports, ready to upload to any hosting
```
`site-converter folder` opens it; `edit`, `preview` and `deploy` accept a website name from it, e.g. `site-converter edit psiholog-augsburg.com`.

**From the source code:** `npm install`, `npm run build`, then `node dist/cli.js` (or `npm link` once to get the `site-converter` command).

## How it works

```
URL → 1. Capture (WordPress API + browser crawl, screenshots desktop/mobile, design tokens, fonts, media)
    → 2. AI analysis (brand, colours, navigation)
    → 3. AI page design from screenshots, using predefined template sections (cheap, consistent)
    → 4. Content filled in by code (exact text, images, posts)
    → 5. Build (Astro, static) → screenshot → compare with original → AI fix rounds (keeps the best version)
    → 6. Review in your browser: approve, or ask for changes (chat), undo
    → 7. Deploy: GitHub Pages / Vercel / ZIP
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Commands

| Command | What it does |
|---|---|
| `site-converter` | Interactive menu |
| `site-converter convert <url>` | Full conversion (`--out`, `--max-pages` (0 = all, default 150), `--max-depth` (0 = unlimited), `--provider`, `--yes`, `--no-review`, `--resume`, `--no-cache`, `--json`) |
| `site-converter edit [dir or name]` | Review, chat edits, undo, deploy an existing project |
| `site-converter folder` | Open the folder with your converted websites and ZIP exports |
| `site-converter preview [dir]` | Build and open locally |
| `site-converter deploy [dir]` | GitHub Pages, Vercel or ZIP (`--target github\|vercel\|zip`) |
| `site-converter setup` | AI provider, model, API key, spending cap |
| `site-converter agents` | See and customise the AI agents: model per agent, prompts (`list`, `show`, `edit`, `set`, `reset`, `path`) |
| `site-converter doctor [--fix]` | Check Node, npm, git, browser, AI settings |

API keys can also come from environment variables: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`.

## The generated website

A small, readable project:
```
src/data/site.json        name, menu, footer, colours, fonts, business details, form endpoint
src/data/pages/*.json     one file per page: title, SEO description, sections or HTML
public/media/             images      public/fonts/   self-hosted fonts
```
Build with `npm run build`; output is plain static files in `dist/`.

**Contact forms** are rebuilt with the same fields and look. Messages are delivered once you set `forms.endpoint` in `site.json` (your backend, Resend or a form service). Until then visitors see a friendly "not connected yet" note instead of a silently broken form.

**Settings in `site.json`:** `privacy.consentEmbeds` (click-to-load maps and videos, default on), `analytics` (cookieless Plausible, Umami or Cloudflare), `strings` (override any interface text), `lang`.

**AI-ready repository:** every generated site includes `AGENTS.md` plus `CLAUDE.md`, `GEMINI.md`, Copilot and Cursor instructions, so a coding agent knows how to edit it (content in JSON, keep URLs, build command).

**Credit line:** generated sites include a very small "Built with Site Converter by KronWeb.ro" line in the footer and an HTML comment. Remove both with `"credit": false` in `src/data/site.json`.

## FAQ

**Is it really free?** The tool is free and open source. You pay your AI provider directly (typically $1–3 per site), or use a free local model / No-AI mode.

**Will my Google rankings drop?** URLs, titles, descriptions and canonical tags are kept, and a sitemap is generated. Always check the report before switching your domain.

**Can it convert Elementor / Divi sites?** Yes. Page-builder pages are rebuilt from screenshots, which is exactly where clean code helps most.

**WooCommerce / online shops?** Not yet. Shop pages are detected and skipped.

**Can I convert someone else's website?** Only convert sites you own or have permission for. Copying others' design or content may violate copyright.

## Use it as a library

```ts
import { convertSite, registerDeployTarget } from "site-converter";

const { project, generate } = await convertSite({
  url: "https://example.com",
  outDir: "./example-site",
  onEvent: (e) => e.type === "status" && console.log(e.message),
});
console.log(generate?.pages.map((p) => `${p.path}: ${p.desktop}%`));
```

Extension points (AI providers, platform adapters, section types, deploy targets) are documented in [CONTRIBUTING.md](CONTRIBUTING.md#extending) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Contributing

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md):
```bash
npm install
npm run dev -- convert https://example.com --provider mock   # no AI, free
npm run lint && npm run typecheck && npm test
```
Working with a coding agent? [AGENTS.md](AGENTS.md) is the single instruction file (Claude Code, Codex, Cursor, Copilot and Gemini CLI files are generated from it with `npm run agents:sync`), and Claude Code gets project skills: `/add-provider`, `/add-section`, `/tune-agent`, `/e2e`, `/release`.

Roadmap and known gaps: [docs/ROADMAP.md](docs/ROADMAP.md). Rebranding/forking: the product name lives in `src/brand.ts` (`npm run rename -- new-slug "New Name"`).

## License

MIT © [Radu Lepadatu](https://github.com/Radulepy) / [KronWeb.ro](https://kronweb.ro)

<!-- Keywords: wordpress to static site, wordpress static site generator, convert wordpress to html, migrate wordpress, elementor to static, wix to static site, squarespace to static, website converter, ai website rebuild, screenshot to code, astro migration, github pages, vercel -->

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
- **Looks like the original:** an AI designs each key page from **screenshots** (desktop and mobile) and the page's real content, then compares the result with the original and fixes differences (with a measured match score).
- **Never invents content:** the AI references the captured text and images; code copies them exactly. Blog posts are imported directly, so a 500-post blog costs the same as a 5-post blog.
- **Cheap:** typical sites cost about **$1–3** in AI usage. You see an estimate first and set a spending cap (default $5).
- **Your choice of AI:** Anthropic Claude, OpenAI GPT, Google Gemini, xAI Grok, or **local models** (Ollama, LM Studio). Or "No AI" rule-based mode for free.
- **Edit by chatting:** "make the header dark blue", "add a FAQ about prices": the preview reloads, every change is saved, and **undo** always works.
- **SEO + GEO ready template:** responsive, accessible, structured data (Organization/LocalBusiness, WebPage, BlogPosting, BreadcrumbList, FAQPage), sitemap, `llms.txt`.
- **Keeps your URLs** so search rankings carry over.
- **Privacy by default:** private posts, drafts and form submissions are never exported. Fonts are self-hosted (no Google Fonts calls).
- **Deploy in one step:** GitHub Pages (repo plus automatic build), Vercel, or a ZIP for any hosting (cPanel/FTP).
- **Robust:** one broken page or private item never stops the run; everything is listed in the report.

## Quick start

### Option 1: download the app (no installs needed)
Download the latest release for your system from **[Releases](https://github.com/Radulepy/site-converter/releases)**, unzip, and double-click:
- Windows: `Site Converter.cmd`
- macOS: `Site Converter.command` (first time: right-click → Open; the app is not signed yet)

### Option 2: with Node.js 20+
```bash
npx site-converter            # interactive menu
npx site-converter convert https://example.com
```

The first run asks for your AI provider and API key (stored only on your computer). A browser for screenshots is used automatically (Chrome or Edge if installed, otherwise downloaded once).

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
| `site-converter convert <url>` | Full conversion (`--out`, `--max-pages`, `--provider`, `--yes`, `--no-review`) |
| `site-converter edit [dir]` | Review, chat edits, undo, deploy an existing project |
| `site-converter preview [dir]` | Build and open locally |
| `site-converter deploy [dir]` | GitHub Pages, Vercel or ZIP (`--target github\|vercel\|zip`) |
| `site-converter setup` | AI provider, model, API key, spending cap |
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
Roadmap and known gaps: [docs/ROADMAP.md](docs/ROADMAP.md). Rebranding/forking: the product name lives in `src/brand.ts` (`npm run rename -- new-slug "New Name"`).

## License

MIT © [Radu Lepadatu](https://github.com/Radulepy) / [KronWeb.ro](https://kronweb.ro)

<!-- Keywords: wordpress to static site, wordpress static site generator, convert wordpress to html, migrate wordpress, elementor to static, wix to static site, squarespace to static, website converter, ai website rebuild, screenshot to code, astro migration, github pages, vercel -->

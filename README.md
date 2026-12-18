# Site Converter: turn your WordPress site into a fast static website with AI

**Site Converter is a free, open-source tool that turns an existing website (WordPress, Elementor, Divi, Wix, Squarespace, Webflow and others) into a fast, secure static website that looks like the original.** It takes screenshots of every page, lets an AI rebuild each page on a clean modern template, and publishes the result to GitHub Pages, Vercel or any web hosting.

- **For:** website owners, agencies and freelancers. No coding needed.
- **Runs on:** Windows, macOS and Linux, on your own computer.
- **Cost:** the tool is free (MIT license). The AI usually costs about **$1–3 per website**, or $0 with a local model or "No AI" mode.
- **Made by:** [KronWeb.ro](https://kronweb.ro). Status: early preview (v0.1), feedback welcome.

---

## Contents

- [Start in 3 steps](#start-in-3-steps)
- [Why move from WordPress to a static site?](#why-move-from-wordpress-to-a-static-site)
- [What Site Converter does](#what-site-converter-does)
- [How it works](#how-it-works)
- [Frequently asked questions](#frequently-asked-questions)
- [Commands](#commands)
- [The website you get](#the-website-you-get)
- [For developers](#for-developers)

---

## Start in 3 steps

### 1. Get Site Converter

Pick **one** way:

| You are on | Do this |
|---|---|
| **Windows** | Download **`site-converter-…-win-x64.exe`** from **[Releases](https://github.com/Radulepy/site-converter/releases)** and double-click it. That's all: one file, nothing to unzip. (The first start takes about 15 seconds.) |
| **macOS** | Download the latest file from **[Releases](https://github.com/Radulepy/site-converter/releases)**, unzip it, **right-click** `Site Converter.command` and choose **Open** (only the first time). |
| **Linux** | Download from **[Releases](https://github.com/Radulepy/site-converter/releases)**, unzip, run `./site-converter`. |
| **Any computer, from the code** | On GitHub click **Code → Download ZIP**, unzip, double-click `Site Converter.cmd` (Windows) or `Site Converter.command` (Mac), or run `./start.sh` (Linux). |

**You don't need to install anything.** If your computer is missing Node.js (the program Site Converter runs on), it asks once, *"Download it now? (Y/n)"*. Press **Enter** and it downloads a private copy, checks it against nodejs.org's fingerprints and uses it only for Site Converter. Nothing else on your computer changes.

> **Windows warning?** If you see "Windows protected your PC", click **More info**, then **Run anyway**. The app is not code-signed yet.

### 2. Connect an AI

The first time, Site Converter asks which AI to use (Claude, GPT, Gemini, Grok, or a free local model) and for your **API key**.

To enter the key: **copy it** in your browser (select it, then Ctrl+C), go back to Site Converter and press **Enter**. It reads the key from the clipboard and shows only the first and last letters. The key stays on your computer.

### 3. Convert your website

Type your website address, for example `https://www.your-site.com`, and press **Enter**. Site Converter shows the expected AI cost first and never spends more than your limit (default **$5**).

When it finishes, your new website opens in the browser. You can:
- **approve it**,
- **ask for changes in plain words** ("make the header dark blue"), with **undo** at any time,
- **publish it** to GitHub Pages, Vercel, or download a ZIP for any hosting (cPanel, FTP).

Your websites are saved in **Documents → Site Converter → websites**, and ZIP exports in **Documents → Site Converter → exports**.

---

## Why move from WordPress to a static site?

A static website is a set of plain HTML files. There is no database, no admin login and no PHP, so there is almost nothing to hack, update or pay for.

| | WordPress or page builder | Static site from Site Converter |
|---|---|---|
| **Speed** | Often 2–6 seconds, heavy CSS and JavaScript | Plain HTML, typically 95–100 Lighthouse performance |
| **Security** | Plugins, logins and updates to keep safe | Nothing to hack: no database, no admin, no PHP |
| **Hosting cost** | Paid PHP hosting | Free on GitHub Pages, Vercel, Netlify or Cloudflare |
| **Maintenance** | Constant plugin and core updates | None |
| **SEO** | Depends on plugins | Built in: meta tags, Open Graph, structured data, sitemap, canonical URLs |
| **AI search (GEO)** | Rarely prepared | `llms.txt`, structured data and clean headings for ChatGPT, Gemini, Perplexity and Google AI Overviews |

Example: on our WordPress test site the homepage went from **334 KB to 71 KB (−79%)**.

---

## What Site Converter does

### It keeps your site recognisable
- **Looks like the original.** The AI designs each page from **desktop and mobile screenshots**, compares the new page with the old one and fixes differences, with a measured match score.
- **Never invents your content.** Your exact text, images and blog posts are copied by code, not rewritten by the AI. A 500-post blog costs the same as a 5-post blog.
- **Keeps your URLs, titles and descriptions**, so your Google rankings can carry over.
- **Keeps your links.** It maps how every page links to the others and checks the new site against that map (99% of links kept on our test site).

### It reads the whole website
- Works with **any website**: WordPress first (exact content, posts, categories and SEO data from the WordPress API), and any other site through a real browser.
- Follows **every internal link at any depth** (menus, content, footer) and screenshots **every page** on desktop and mobile.

### It protects what must not change
- **Legal texts are copied word for word:** terms and conditions, privacy policy, Impressum, cookie policy and the footer's legal lines (company and registration numbers, VAT, ANPC badges). They are checked sentence by sentence after every build, and protected from chat edits.
- **Notes for your lawyer** when something looks outdated, for example a link to the closed EU ODR platform, or a privacy policy that still mentions Google Analytics. The text itself is never changed.
- **Private posts, drafts and form submissions are never exported.**

### It makes the new site better
- **Mobile and tablet checks** at 320, 390, 768 and 1024 px, following WCAG 2.2 and Google's mobile-first rules.
- **GDPR-friendly:** maps and videos load only after a click, YouTube uses its no-cookie player, fonts are hosted on your site, and trackers like Google Analytics are reported but not copied. Cookieless analytics (Plausible, Umami, Cloudflare) are kept.
- **SEO checks** for titles, descriptions, headings, image alt text and broken links, plus redirects for old image URLs and an RSS feed.
- **Speaks your site's language:** buttons, menus, form messages and the 404 page in English, Romanian, German, French, Spanish, Italian, Dutch or Portuguese.
- **Smaller images:** resized and recompressed, with camera and GPS data removed.

### It keeps costs low
- **About $1–3 per website** in AI usage, with an estimate first and a spending cap.
- **Your choice of AI:** Anthropic Claude, OpenAI GPT, Google Gemini, xAI Grok, local models (Ollama, LM Studio), or free "No AI" mode.
- **Re-runs cost almost nothing:** repeated AI requests are cached.
- **Pick a model per job:** cheap models for simple steps, your best model for design ([AI agents guide](docs/AI-AGENTS.md)).

---

## How it works

1. **Capture:** reads your site (WordPress API and a real browser), takes desktop and mobile screenshots, collects colours, fonts and images.
2. **Analyse:** the AI identifies your brand, colours and navigation.
3. **Design:** the AI rebuilds each page from its screenshots using ready-made template sections.
4. **Fill in content:** code inserts your exact text, images and posts.
5. **Build and compare:** the new site is built, screenshotted and compared with the original; the AI fixes differences and keeps the best version.
6. **Review:** you check it in your browser, ask for changes in plain words, undo anything.
7. **Publish:** GitHub Pages, Vercel or a ZIP file.

Technical details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Frequently asked questions

### What is Site Converter?
Site Converter is a free, open-source program that converts an existing website, such as a WordPress site, into a static website. It uses AI to rebuild the design from screenshots and copies the original text and images exactly.

### Do I need to know how to code?
No. You double-click to start it, answer a few questions and review the result in your browser. Changes can be asked for in plain words.

### Do I need to install Node.js?
No. If Node.js is missing or too old, Site Converter asks once and downloads a private copy just for itself. Your computer's other programs are not changed.

### How much does it cost?
The tool is free. You pay your AI provider directly, usually **$1–3 per website**. You see an estimate before anything is spent, and a spending limit (default $5) stops it from going over. Local models and "No AI" mode cost nothing.

### Which AI models can I use?
Anthropic Claude, OpenAI GPT, Google Gemini, xAI Grok, or a local model through Ollama or LM Studio.

### Will my Google rankings drop?
Site Converter keeps your URLs, page titles, descriptions and canonical tags, and creates a sitemap. Check the report before you switch your domain to the new site.

### Can it convert Elementor or Divi websites?
Yes. Page-builder pages are rebuilt from screenshots into clean, fast code.

### Can it convert Wix, Squarespace or Webflow websites?
Yes. Any public website can be captured through a real browser. WordPress sites get the most exact results, because their content is also read through the WordPress API.

### Does it work for online shops (WooCommerce)?
Not yet. Shop pages are detected and skipped.

### Where are my websites saved?
In **Documents → Site Converter**: `websites` for each converted site and its report, `exports` for ZIP files ready to upload.

### Can I convert someone else's website?
Only convert websites you own or have permission to convert. Copying someone else's design or content may break copyright law.

---

## Commands

You can do everything from the menu. If you prefer typing commands:

| Command | What it does |
|---|---|
| `site-converter` | Open the menu |
| `site-converter convert <url>` | Convert a website |
| `site-converter edit [name]` | Review, change, undo or publish a converted website |
| `site-converter preview [name]` | Build a website and open it in your browser |
| `site-converter deploy [name]` | Publish to GitHub Pages, Vercel or a ZIP |
| `site-converter folder` | Open the folder with your websites and ZIP exports |
| `site-converter setup` | Choose the AI, model, API key and spending limit |
| `site-converter agents` | Choose a model and prompt for each AI step |
| `site-converter doctor [--fix]` | Check (and fix) Node.js, npm, git, browser and AI settings |

<details>
<summary>Options for <code>convert</code></summary>

`--out <dir>`, `--max-pages <n>` (default 150, 0 = all), `--max-depth <n>` (0 = unlimited), `--provider <id>`, `--yes`, `--no-review`, `--resume` (rebuild from the saved capture), `--no-cache`, `--json` (machine-readable progress).

API keys can also come from environment variables: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`. The output folder can be changed in `setup` or with `SITE_CONVERTER_OUTPUT`.
</details>

---

## The website you get

A small, readable project that any developer or coding agent can edit:

```
src/data/site.json        name, menu, footer, colours, fonts, business details, form endpoint
src/data/pages/*.json     one file per page: title, SEO description, sections or HTML
public/media/             images
public/fonts/             self-hosted fonts
```

Build it with `npm run build`; the finished site is plain files in `dist/`.

- **Contact forms** keep their fields and look. They deliver messages once you set `forms.endpoint` in `site.json`; until then visitors see a friendly "not connected yet" note.
- **Settings in `site.json`:** `privacy.consentEmbeds` (click-to-load maps and videos, on by default), `analytics` (Plausible, Umami or Cloudflare), `strings` (change any interface text), `lang`.
- **Ready for coding agents:** each site includes `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, Copilot and Cursor instructions.
- **Credit line:** a small "Built with Site Converter by KronWeb.ro" line in the footer. Remove it with `"credit": false` in `src/data/site.json`.

---

## For developers

### Run from the code
```bash
npm install
npm run dev                                                  # menu
npm run dev -- convert https://example.com --provider mock   # no AI, free
npm run lint && npm run typecheck && npm test
```
Needs Node.js 22.12 or newer (22.18+ to build). With Node already installed you can also run `npx site-converter`; on an older Node it offers to download a private copy and restarts on it.

### Build the downloads
```bash
npm run build
npm run bundle    # portable folder + ZIP for this system in release/ (includes Node.js)
npm run exe       # Windows only: "Site Converter.exe" in the project folder
```
`Site Converter.exe` is a single file to double-click: it contains Node.js and the app, unpacks itself once into `%LOCALAPPDATA%\Site Converter` (about 15 seconds) and then starts in about 2 seconds. It is about 140 MB, so it is not stored in git, and it is not code-signed yet. Each GitHub release attaches it as `site-converter-<version>-win-x64.exe` (`npm run exe -- --release` makes that copy in `release/`).

### Use it as a library
```ts
import { convertSite } from "site-converter";

const { generate } = await convertSite({
  url: "https://example.com",
  outDir: "./example-site",
  onEvent: (e) => e.type === "status" && console.log(e.message),
});
console.log(generate?.pages.map((p) => `${p.path}: ${p.desktop}%`));
```

### Contribute
Issues and pull requests are welcome: start with [CONTRIBUTING.md](CONTRIBUTING.md). Extension points (AI providers, platform adapters, section types, deploy targets) are described there and in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Roadmap: [docs/ROADMAP.md](docs/ROADMAP.md).

Working with a coding agent? [AGENTS.md](AGENTS.md) is the single instruction file; Claude Code also gets project skills (`/add-provider`, `/add-section`, `/tune-agent`, `/e2e`, `/release`). To rebrand a fork, change `src/brand.ts` or run `npm run rename -- new-slug "New Name"`.

---

## License

MIT © [Radu Lepadatu](https://www.linkedin.com/in/radu-lepadatu-lepysoft/) / [KronWeb.ro](https://kronweb.ro)

<!-- Keywords: wordpress to static site, convert wordpress to static html, wordpress static site generator, migrate wordpress to static, wordpress to github pages, wordpress to vercel, elementor to static site, divi to static site, wix to static site, squarespace to static site, webflow to static site, ai website converter, ai website rebuild, screenshot to code, website migration tool, static site generator, astro, gdpr website, fast website, seo, geo, generative engine optimization -->

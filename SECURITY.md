# Security policy

## Reporting a vulnerability

Please **do not open a public issue**. Email **contact@kronweb.ro** (or use GitHub's "Report a vulnerability" on the Security tab) with steps to reproduce. We aim to respond within 7 days.

## What we care about

- **API keys and tokens** are stored only on the user's computer (config file with owner-only permissions) or read from environment variables. They are never written into generated projects or logs.
- **Private content** (drafts, private pages, form submissions, protected post types) must never be exported.
- **Generated sites** must not include scripts or iframes from the source site except an allow-list of embeds (YouTube, Vimeo, Google Maps, Spotify, SoundCloud).
- The tool must only be used on websites the user owns or has permission to copy.

## How the tool enforces this

- **Untrusted input:** both the source website and AI answers are treated as untrusted. Everything that reaches a generated site passes through `src/core/safety.ts` and `cleanHtml`/`sanitizeSpec` (`src/generate/content.ts`): only `http(s)`, `mailto`, `tel` and relative links; no event handlers or scripts; CSS without `@import`, external `url()` or `</style>` breakouts; SVG files without scripts. Tests with attack payloads: `test/unit/safety.test.ts`.
- **Prompt injection:** website text could try to instruct the AI ("ignore previous instructions…"). Every agent prompt ends with a security rule that is added in code and can't be removed by editing agent files, and the sanitizer runs on the answer anyway.
- **Tokens:** GitHub pushes authenticate through `GIT_CONFIG_*` environment variables, so the token never appears in process lists, `.git/config` or error messages.
- **Embeds:** allowed embeds are click-to-load placeholders until the visitor chooses to load them (GDPR); YouTube uses `youtube-nocookie.com`.
- **Local preview:** the preview server only serves files inside `dist/` and binds to `127.0.0.1`.

# Security policy

## Reporting a vulnerability

Please **do not open a public issue**. Email **contact@kronweb.ro** (or use GitHub's "Report a vulnerability" on the Security tab) with steps to reproduce. We aim to respond within 7 days.

## What we care about

- **API keys and tokens** are stored only on the user's computer (config file with owner-only permissions) or read from environment variables. They are never written into generated projects or logs.
- **Private content** (drafts, private pages, form submissions, protected post types) must never be exported.
- **Generated sites** must not include scripts or iframes from the source site except an allow-list of embeds (YouTube, Vimeo, Google Maps, Spotify, SoundCloud).
- The tool must only be used on websites the user owns or has permission to copy.

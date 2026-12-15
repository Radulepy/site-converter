/**
 * Single source of truth for the product name.
 * Change these values (or run `npm run rename -- <new-slug> "<New Name>"`)
 * to rebrand the CLI, the generated sites and the footer credit.
 */
export const BRAND = {
  /** CLI command, npm package and repo slug */
  slug: "site-converter",
  /** Human readable name */
  name: "Site Converter",
  tagline: "Turn any website into a fast, SEO-ready static site with AI",
  repoUrl: "https://github.com/Radulepy/site-converter",
  author: "KronWeb.ro",
  authorUrl: "https://kronweb.ro",
  /** Folder inside each generated project holding capture data, logs and versions */
  workDir: ".site-converter",
  /** Config folder name in the user's home config directory */
  configDirName: "site-converter",
  envPrefix: "SITE_CONVERTER",
} as const;

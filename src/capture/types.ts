import type { PageWeight, Tracker } from "./weight.js";
export interface Block {
  /** Stable id used by the AI to reference content, e.g. "p3.b12" */
  id: string;
  section: number;
  tag: "heading" | "text" | "list" | "image" | "button" | "link" | "quote" | "table" | "form" | "embed" | "bg" | "caption";
  level?: number;
  text?: string;
  html?: string;
  src?: string;
  alt?: string;
  href?: string;
  fields?: FormField[];
  submitLabel?: string;
  rect: { x: number; y: number; w: number; h: number };
}

export interface FormField {
  name: string;
  label: string;
  type: string;
  required: boolean;
  options?: string[];
  placeholder?: string;
}

export interface DesignTokens {
  bodyFont: string;
  headingFont: string;
  textColor: string;
  bgColor: string;
  headingColor: string;
  headingWeight: string;
  linkColor: string;
  buttonBg?: string;
  buttonText?: string;
  buttonRadius?: string;
  headerBg: string;
  headerText: string;
  footerBg: string;
  footerText: string;
  baseSize: string;
  contentWidth: number;
  fontFaces: { family: string; src: string; weight?: string; style?: string; format?: string }[];
}

export interface PageExtract {
  url: string;
  title: string;
  description: string;
  ogImage?: string;
  canonical?: string;
  lang: string;
  favicon?: string;
  generator?: string;
  nav: { label: string; href: string }[];
  logo?: { src?: string; text?: string };
  siteTitle?: string;
  footer: { text: string; links: { label: string; href: string }[] };
  blocks: Block[];
  sectionCount: number;
  mainHtml: string;
  tokens: DesignTokens;
  docHeight: number;
  bodyClass: string;
  hints: string[];
}

export interface Shot {
  full: string;
  tiles: string[];
  width: number;
  height: number;
  /** small PNG used for similarity scoring */
  thumb: string;
}

export interface CapturedPage {
  id: string;
  url: string;
  path: string;
  kind: "home" | "page" | "post" | "archive" | "contact";
  title: string;
  description: string;
  image?: string;
  date?: string;
  modified?: string;
  author?: string;
  categories?: string[];
  tags?: string[];
  excerpt?: string;
  /** clean content HTML (from WordPress REST when available) */
  contentHtml?: string;
  extract?: PageExtract;
  shots?: { desktop?: Shot; mobile?: Shot };
  layoutKey?: string;
  /** Network cost of the original page (desktop, after scrolling) */
  weight?: PageWeight;
}

/** Cookieless analytics found on the original site, carried over to the new one. */
export interface AnalyticsConfig {
  provider: "plausible" | "umami" | "cloudflare";
  id: string;
  src?: string;
}

export interface CapturedSite {
  url: string;
  origin: string;
  capturedAt: string;
  platform: { name: string; pageBuilder?: string; evidence: string[]; wpRest: boolean };
  name: string;
  description: string;
  lang: string;
  logo?: string;
  favicon?: string;
  nav: { label: string; href: string }[];
  footer: { text: string; links: { label: string; href: string }[] };
  tokens?: DesignTokens;
  pages: CapturedPage[];
  skipped: { url: string; reason: string }[];
  warnings: string[];
  /** original URL → local path under public/ */
  media: Record<string, string>;
  /** Analytics / ads / pixels seen on the homepage */
  trackers?: Tracker[];
  analytics?: AnalyticsConfig;
}

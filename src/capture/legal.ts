import { createHash } from "node:crypto";
import type { CapturedSite } from "./types.js";

/**
 * Legal texts are copied exactly, never redesigned or rewritten by the AI:
 * - legal pages (Impressum, privacy policy, terms, cookie policy, withdrawal, disclaimer…) keep their exact HTML;
 * - legal lines in the footer (copyright, company name and registration numbers, VAT, ANPC) are kept verbatim;
 * - legal badges in the footer (e.g. the ANPC SAL pictogram) keep their image and link.
 * The record is saved as .site-converter/legal.json (+ one .txt per page for review), given to the AI as read-only
 * context, protected from chat edits, and verified word for word after every build.
 */

export type LegalType = "imprint" | "privacy" | "cookies" | "terms" | "withdrawal" | "disclaimer" | "consumer" | "accessibility";

const TYPES: [LegalType, RegExp][] = [
  ["imprint", /impressum|imprint|mentions-legales|aviso-legal|note-legali|colofon|informatii-legale|date-de-identificare|legal-notice/],
  ["cookies", /cookie/],
  [
    "privacy",
    /privacy|datenschutz|confidentialitate|protectia-datelor|prelucrarea-datelor|gdpr|dsgvo|rgpd|privacidad|riservatezza|privacyverklaring|privacidade/,
  ],
  [
    "terms",
    /terms|termeni|conditii|agb|nutzungsbedingungen|geschaftsbedingungen|cgv|cgu|conditions-generales|condiciones|termini-e-condizioni|algemene-voorwaarden|termos/,
  ],
  ["withdrawal", /widerruf|retragere|withdrawal|droit-de-retractation|desistimiento|recesso/],
  ["disclaimer", /disclaimer|haftungsausschluss|declinarea-responsabilitatii/],
  ["consumer", /anpc|protectia-consumatorului|consumer-rights|verbraucher/],
  ["accessibility", /accessibility|barrierefreiheit|accesibilitate|accessibilite/],
];

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-");

/** Which kind of legal page this is (by its address or title), or null. */
export function legalTypeOf(path: string, title = ""): LegalType | null {
  const hay = `${slugify(path)} ${slugify(title)}`;
  for (const [type, re] of TYPES) if (re.test(hay)) return type;
  return null;
}

/** Copyright, company and registration details: kept word for word. */
const LEGAL_LINE =
  /©|\(c\)\s*\d{4}|copyright|all rights reserved|drepturile rezervate|alle rechte vorbehalten|tous droits r[ée]serv[ée]s|todos los derechos|tutti i diritti|alle rechten voorbehouden|\b(cui|cif|c\.u\.i\.?|cod fiscal|nr\.?\s?reg|reg\.?\s?com|onrc|euid|vat|tva|ust-?id(nr)?|ust\.?-?idnr|uid|steuer-?nr|steuernummer|hrb|hra|handelsregister|amtsgericht|registergericht|iban|capital social|kvk|siret|siren|rcs|nif|anpc)\b|\bJ\s?\d{1,2}\/\d+\/\d{2,4}\b/i;
const COMPANY_FORM = /\b(S\.?R\.?L\.?|S\.A\.|SRL|GmbH|UG|e\.K\.|AG|KG|OHG|GbR|Ltd\.?|LLC|Inc\.?|SAS|SARL|S\.L\.|B\.V\.|N\.V\.|S\.p\.A\.|PFA|SNC)\b/;

export function isLegalLine(line: string): boolean {
  return line.length <= 400 && (LEGAL_LINE.test(line) || COMPANY_FORM.test(line));
}

const LEGAL_BADGE_HREF = /anpc\.ro|reclamatiisal|ec\.europa\.eu\/consumers\/odr|webgate\.ec\.europa\.eu\/odr|consumer-redress|trustedshops|ekomi/i;
const LEGAL_BADGE_ALT = /\b(anpc|sal|sol|odr|litigii|streitbeilegung|dispute)\b/i;
const ODR_LINK = /ec\.europa\.eu\/consumers\/odr|webgate\.ec\.europa\.eu\/odr/i;

export interface LegalPage {
  path: string;
  title: string;
  type: LegalType;
  /** exact HTML as published (platform API, or the page's main content) */
  html: string;
  /** plain text, line by line */
  text: string;
  sha256: string;
  source: "platform" | "page";
}

export interface LegalBadge {
  href: string;
  src: string;
  alt: string;
  w: number;
  h: number;
}

export interface LegalRecord {
  capturedAt: string;
  pages: LegalPage[];
  footer: { lines: string[]; badges: LegalBadge[]; links: { label: string; href: string }[] };
  /** Things a lawyer should look at (outdated links, services the policy doesn't mention…) */
  notes: string[];
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  laquo: "«",
  raquo: "»",
  bdquo: "„",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
  copy: "©",
  reg: "®",
  euro: "€",
};

/** HTML → plain text, one block per line (entities decoded, whitespace normalised). */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote|section|article|dd|dt|figcaption)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .split("\n")
    .map((l) => l.replace(/[ \t ]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** Normalised for comparing "is this sentence still there": case, spacing, quotes and dashes don't matter. */
export function normalizeForCompare(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″«»]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function collectLegal(site: CapturedSite): LegalRecord {
  const pages: LegalPage[] = [];
  for (const p of site.pages) {
    const type = p.legal ?? legalTypeOf(p.path, p.title);
    if (!type) continue;
    const html = p.contentHtml || p.extract?.mainHtml || "";
    if (!html.trim()) continue;
    const text = htmlToText(html);
    pages.push({
      path: p.path,
      title: p.title,
      type,
      html,
      text,
      sha256: createHash("sha256").update(text).digest("hex"),
      source: p.extract ? "page" : "platform",
    });
  }
  const lines = (site.footer.lines ?? site.footer.text.split(/\s{2,}/)).filter(isLegalLine);
  const badges = (site.footer.badges ?? []).filter((b) => LEGAL_BADGE_HREF.test(b.href) || LEGAL_BADGE_ALT.test(b.alt));
  const links = site.footer.links.filter((l) => {
    try {
      const u = new URL(l.href);
      return LEGAL_BADGE_HREF.test(l.href) || legalTypeOf(u.pathname, l.label) !== null;
    } catch {
      return false;
    }
  });

  const notes: string[] = [];
  const everything = [...lines, ...badges.map((b) => b.href), ...links.map((l) => l.href), ...pages.map((p) => p.html)].join("\n");
  if (ODR_LINK.test(everything))
    notes.push(
      "The site links to the EU online dispute resolution (ODR) platform, which closed on 20 July 2025 (Regulation (EU) 2024/3228); the link is no longer required. The text was kept as it is: ask your lawyer whether to remove it.",
    );
  if (/^ro/i.test(site.lang) && (badges.some((b) => /\bsol\b|odr/i.test(`${b.alt} ${b.href}`)) || /\bplatforma sol\b/i.test(everything)))
    notes.push(
      "Romania: ANPC order 270/2026 removed the references to the SOL platform; the SAL pictogram (250×50 px) now links to the platform at reclamatiisal.anpc.ro. Check the footer with your lawyer.",
    );
  if (!pages.some((p) => p.type === "privacy"))
    notes.push("No privacy policy page was found on the original site. Most EU websites need one (GDPR), even without cookies.");
  return { capturedAt: site.capturedAt, pages, footer: { lines, badges, links }, notes };
}

/** What the new site actually does, for checking the privacy policy against it. */
export interface PrivacyFacts {
  /** Cookieless analytics kept on the new site */
  analytics?: string;
  /** Third-party embeds the new site can load (after a click) */
  embeds: string[];
  /** The original loaded Google Fonts; the new site self-hosts fonts */
  googleFontsRemoved: boolean;
}

const MENTIONS: [string, RegExp][] = [
  ["Google Analytics", /google analytics|gtag|\bga4\b/i],
  ["Google Tag Manager", /tag manager/i],
  ["Meta Pixel", /facebook pixel|meta pixel|pixel facebook|facebook-pixel/i],
  ["Hotjar", /hotjar/i],
  ["Microsoft Clarity", /microsoft clarity|clarity\.ms/i],
  ["Google Ads", /google ads|adwords|doubleclick/i],
  ["LinkedIn Insight", /linkedin insight/i],
  ["TikTok Pixel", /tiktok pixel/i],
];

/** Mismatches between the privacy policy text and what the new site does. Advisory: legal texts are never changed. */
export function privacyNotes(record: LegalRecord, facts: PrivacyFacts): string[] {
  const policy = record.pages
    .filter((p) => p.type === "privacy" || p.type === "cookies")
    .map((p) => p.text)
    .join("\n");
  if (!policy) return [];
  const notes: string[] = [];
  // the new site never loads these (they need consent): any mention describes the old site
  const notUsed = MENTIONS.filter(([, re]) => re.test(policy)).map(([n]) => n);
  if (notUsed.length)
    notes.push(
      `Your privacy policy mentions ${notUsed.join(", ")}, which the new site no longer uses. Ask your lawyer whether to update it (the text was kept exactly).`,
    );
  if (facts.googleFontsRemoved && /google fonts/i.test(policy))
    notes.push("Your privacy policy mentions Google Fonts. The new site hosts its fonts itself, so Google is no longer contacted for fonts.");
  const missing = facts.embeds.filter((e) => !new RegExp(e.split(" ")[0], "i").test(policy));
  if (missing.length)
    notes.push(
      `The new site can show ${missing.join(" and ")} (only after the visitor clicks). Your privacy policy doesn't mention ${missing.length > 1 ? "them" : "it"}.`,
    );
  return notes;
}

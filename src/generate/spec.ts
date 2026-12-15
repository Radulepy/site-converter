import { z } from "zod";

import { SectionSchema, type SectionSpec } from "../sections/index.js";

export { SectionSchema, type SectionSpec };

const Color = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, "hex color like #1e3a5f");
export const ThemeSchema = z.object({
  colors: z.object({
    bg: Color,
    surface: Color,
    text: Color,
    muted: Color,
    primary: Color,
    primaryText: Color,
    accent: Color,
    border: Color,
    headerBg: Color,
    headerText: Color,
    footerBg: Color,
    footerText: Color,
  }),
  headingWeight: z.string().optional(),
  radius: z.string().optional(),
  buttonRadius: z.string().optional(),
  maxWidth: z.string().optional(),
  baseSize: z.string().optional(),
  customCss: z.string().max(6000).optional(),
});
export type ThemeSpec = z.infer<typeof ThemeSchema>;
/** Partial theme for fixes and edits: any subset of fields and colours. */
export const ThemePatchSchema = ThemeSchema.extend({ colors: ThemeSchema.shape.colors.partial() }).partial();

export const AnalysisSchema = z.object({
  siteName: z.string(),
  description: z.string().max(320),
  business: z.object({
    type: z.string().describe("schema.org type, e.g. Organization, LocalBusiness, MedicalBusiness, Psychologist, Restaurant"),
    name: z.string(),
    phone: z.string().optional(),
    email: z.string().optional(),
    address: z.string().optional(),
  }),
  nav: z.array(z.object({ label: z.string(), href: z.string() })).max(12),
  footer: z.object({
    text: z.string().optional(),
    links: z
      .array(z.object({ label: z.string(), href: z.string() }))
      .max(16)
      .optional(),
  }),
  theme: ThemeSchema,
  notes: z.array(z.string()).max(10).optional(),
});
export type Analysis = z.infer<typeof AnalysisSchema>;

export const PageSpecSchema = z.object({
  sections: z.array(SectionSchema).min(1).max(30),
  /** Small CSS just for this page (scoped by the generator) */
  pageCss: z.string().max(3000).optional(),
  notes: z.array(z.string()).max(10).optional(),
});
export type PageSpec = z.infer<typeof PageSpecSchema>;

export const FixSchema = PageSpecSchema.extend({
  themePatch: ThemePatchSchema.optional(),
  changes: z.array(z.string()).max(12).optional(),
});
export type FixSpec = z.infer<typeof FixSchema>;

export const EditSchema = z.object({
  /** Which files change: "site" for site.json, or page ids */
  site: z
    .object({
      name: z.string().optional(),
      description: z.string().optional(),
      nav: z.array(z.object({ label: z.string(), href: z.string() })).optional(),
      footer: z.object({ text: z.string().optional(), links: z.array(z.object({ label: z.string(), href: z.string() })).optional() }).optional(),
      business: z.record(z.string(), z.string()).optional(),
      theme: ThemePatchSchema.optional(),
    })
    .optional(),
  pages: z
    .array(
      z.object({
        id: z.string(),
        title: z.string().optional(),
        description: z.string().optional(),
        sections: z.array(SectionSchema).optional(),
        html: z.string().optional(),
        pageCss: z.string().optional(),
      }),
    )
    .optional(),
  summary: z.string(),
});
export type EditSpec = z.infer<typeof EditSchema>;

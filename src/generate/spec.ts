import { z } from "zod";

/** A button/link. Text may reference captured content with {{blockId}}. */
const Button = z.object({ label: z.string(), href: z.string().optional(), style: z.enum(["primary", "secondary"]).optional() });
const Common = {
  background: z.enum(["default", "muted", "primary", "dark"]).optional(),
  spacing: z.enum(["sm", "md", "lg"]).optional(),
  anchor: z.string().optional(),
  eyebrow: z.string().optional(),
  heading: z.string().optional(),
  intro: z.string().optional(),
  headAlign: z.enum(["left", "center"]).optional(),
};

export const SectionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hero"), ...Common, variant: z.enum(["cover", "split", "centered", "simple"]).optional(), text: z.string().optional(), image: z.string().optional(), imageAlt: z.string().optional(), buttons: z.array(Button).optional(), align: z.enum(["left", "center"]).optional(), overlay: z.number().min(0).max(0.9).optional(), level: z.number().optional(), boxed: z.boolean().optional() }),
  z.object({ type: z.literal("richtext"), ...Common, html: z.string(), width: z.enum(["narrow", "normal", "wide"]).optional() }),
  z.object({ type: z.literal("features"), ...Common, columns: z.number().int().min(1).max(4).optional(), style: z.enum(["plain", "cards"]).optional(), items: z.array(z.object({ title: z.string().optional(), text: z.string().optional(), image: z.string().optional(), imageAlt: z.string().optional(), href: z.string().optional(), linkLabel: z.string().optional() })) }),
  z.object({ type: z.literal("mediaText"), ...Common, html: z.string().optional(), image: z.string().optional(), imageAlt: z.string().optional(), imageSide: z.enum(["left", "right"]).optional(), buttons: z.array(Button).optional() }),
  z.object({ type: z.literal("gallery"), ...Common, columns: z.number().int().min(1).max(6).optional(), images: z.array(z.object({ src: z.string(), alt: z.string().optional(), caption: z.string().optional() })) }),
  z.object({ type: z.literal("cards"), ...Common, columns: z.number().int().min(1).max(4).optional(), items: z.array(z.object({ title: z.string(), text: z.string().optional(), image: z.string().optional(), imageAlt: z.string().optional(), href: z.string().optional(), meta: z.string().optional() })) }),
  z.object({ type: z.literal("pricing"), ...Common, table: z.object({ headers: z.array(z.string()).optional(), rows: z.array(z.array(z.string())) }).optional(), plans: z.array(z.object({ name: z.string(), price: z.string(), period: z.string().optional(), text: z.string().optional(), features: z.array(z.string()).optional(), featured: z.boolean().optional(), cta: Button.optional() })).optional() }),
  z.object({ type: z.literal("faq"), ...Common, items: z.array(z.object({ q: z.string(), a: z.string() })) }),
  z.object({ type: z.literal("testimonials"), ...Common, items: z.array(z.object({ quote: z.string(), author: z.string().optional(), role: z.string().optional() })) }),
  z.object({ type: z.literal("stats"), ...Common, items: z.array(z.object({ value: z.string(), label: z.string() })) }),
  z.object({ type: z.literal("cta"), ...Common, text: z.string().optional(), style: z.enum(["band", "boxed"]).optional(), buttons: z.array(Button).optional() }),
  z.object({ type: z.literal("contact"), ...Common, text: z.string().optional(), form: z.string().optional(), submitLabel: z.string().optional(), details: z.object({ phone: z.string().optional(), email: z.string().optional(), address: z.string().optional(), hours: z.string().optional() }).optional(), mapEmbed: z.string().optional() }),
  z.object({ type: z.literal("map"), ...Common, embedUrl: z.string(), height: z.number().optional() }),
  z.object({ type: z.literal("postList"), ...Common, limit: z.number().int().optional(), columns: z.number().int().min(1).max(4).optional(), showImages: z.boolean().optional() }),
  z.object({ type: z.literal("html"), ...Common, html: z.string() }),
]);
export type SectionSpec = z.infer<typeof SectionSchema>;

const Color = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, "hex color like #1e3a5f");
export const ThemeSchema = z.object({
  colors: z.object({
    bg: Color, surface: Color, text: Color, muted: Color, primary: Color, primaryText: Color, accent: Color, border: Color,
    headerBg: Color, headerText: Color, footerBg: Color, footerText: Color,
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
    name: z.string(), phone: z.string().optional(), email: z.string().optional(), address: z.string().optional(),
  }),
  nav: z.array(z.object({ label: z.string(), href: z.string() })).max(12),
  footer: z.object({ text: z.string().optional(), links: z.array(z.object({ label: z.string(), href: z.string() })).max(16).optional() }),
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
  site: z.object({
    name: z.string().optional(),
    description: z.string().optional(),
    nav: z.array(z.object({ label: z.string(), href: z.string() })).optional(),
    footer: z.object({ text: z.string().optional(), links: z.array(z.object({ label: z.string(), href: z.string() })).optional() }).optional(),
    business: z.record(z.string(), z.string()).optional(),
    theme: ThemePatchSchema.optional(),
  }).optional(),
  pages: z.array(z.object({
    id: z.string(),
    title: z.string().optional(),
    description: z.string().optional(),
    sections: z.array(SectionSchema).optional(),
    html: z.string().optional(),
    pageCss: z.string().optional(),
  })).optional(),
  summary: z.string(),
});
export type EditSpec = z.infer<typeof EditSchema>;

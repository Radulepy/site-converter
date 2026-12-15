import { z } from "zod";
import { Button, defineSection } from "./define.js";

const image = { image: z.string().optional(), imageAlt: z.string().optional() };

export const hero = defineSection(
  "hero",
  'variant "cover" (background image + overlay + light text; boxed:true when the image sits inside the content column) | "split" (text left, image right) | "centered" (no image) | "simple"; fields: heading, text, image, imageAlt, buttons[{label,href,style}], align "left"|"center", overlay 0-0.9, level (1 = h1 default, 2 = h2)',
  {
    variant: z.enum(["cover", "split", "centered", "simple"]).optional(),
    text: z.string().optional(),
    ...image,
    buttons: z.array(Button).optional(),
    align: z.enum(["left", "center"]).optional(),
    overlay: z.number().min(0).max(0.9).optional(),
    level: z.number().optional(),
    boxed: z.boolean().optional(),
  },
);

export const richtext = defineSection(
  "richtext",
  'html (p, h2, h3, h4, ul, ol, li, a, strong, em, blockquote, table, figure, img, br), width "narrow"|"normal"|"wide"',
  { html: z.string(), width: z.enum(["narrow", "normal", "wide"]).optional() },
);

export const features = defineSection("features", 'items[{title, text, image?, href?, linkLabel?}], columns 1-4, style "plain"|"cards"', {
  columns: z.number().int().min(1).max(4).optional(),
  style: z.enum(["plain", "cards"]).optional(),
  items: z.array(
    z.object({ title: z.string().optional(), text: z.string().optional(), ...image, href: z.string().optional(), linkLabel: z.string().optional() }),
  ),
});

export const mediaText = defineSection("mediaText", 'html, image, imageAlt, imageSide "left"|"right", buttons', {
  html: z.string().optional(),
  ...image,
  imageSide: z.enum(["left", "right"]).optional(),
  buttons: z.array(Button).optional(),
});

export const gallery = defineSection("gallery", "images[{src, alt, caption?}], columns 1-6", {
  columns: z.number().int().min(1).max(6).optional(),
  images: z.array(z.object({ src: z.string(), alt: z.string().optional(), caption: z.string().optional() })),
});

export const cards = defineSection("cards", "items[{title, text?, image?, href?, meta?}], columns 1-4", {
  columns: z.number().int().min(1).max(4).optional(),
  items: z.array(z.object({ title: z.string(), text: z.string().optional(), ...image, href: z.string().optional(), meta: z.string().optional() })),
});

export const pricing = defineSection("pricing", "table{headers[], rows[[]]} OR plans[{name, price, period?, text?, features[], featured?, cta?}]", {
  table: z.object({ headers: z.array(z.string()).optional(), rows: z.array(z.array(z.string())) }).optional(),
  plans: z
    .array(
      z.object({
        name: z.string(),
        price: z.string(),
        period: z.string().optional(),
        text: z.string().optional(),
        features: z.array(z.string()).optional(),
        featured: z.boolean().optional(),
        cta: Button.optional(),
      }),
    )
    .optional(),
});

export const faq = defineSection("faq", "items[{q, a}] (also emits FAQPage structured data)", { items: z.array(z.object({ q: z.string(), a: z.string() })) });

export const testimonials = defineSection("testimonials", "items[{quote, author?, role?}]", {
  items: z.array(z.object({ quote: z.string(), author: z.string().optional(), role: z.string().optional() })),
});

export const stats = defineSection("stats", "items[{value, label}]", { items: z.array(z.object({ value: z.string(), label: z.string() })) });

export const cta = defineSection("cta", 'text, buttons, style "band"|"boxed"', {
  text: z.string().optional(),
  style: z.enum(["band", "boxed"]).optional(),
  buttons: z.array(Button).optional(),
});

export const contact = defineSection(
  "contact",
  "text, form (a form block reference), submitLabel, details{phone, email, address, hours}, mapEmbed (iframe URL)",
  {
    text: z.string().optional(),
    form: z.any().optional(),
    submitLabel: z.string().optional(),
    fields: z
      .array(
        z.object({
          name: z.string(),
          label: z.string(),
          type: z.string(),
          required: z.boolean().optional(),
          options: z.array(z.string()).optional(),
          placeholder: z.string().optional(),
        }),
      )
      .optional(),
    details: z.object({ phone: z.string().optional(), email: z.string().optional(), address: z.string().optional(), hours: z.string().optional() }).optional(),
    mapEmbed: z.string().optional(),
  },
);

export const map = defineSection("map", "embedUrl, height", { embedUrl: z.string(), height: z.number().optional() });

export const postList = defineSection("postList", "limit, columns, showImages (lists the site's blog posts automatically)", {
  limit: z.number().int().optional(),
  columns: z.number().int().min(1).max(4).optional(),
  showImages: z.boolean().optional(),
});

export const html = defineSection("html", "html (last resort for things no other type can express)", { html: z.string() });

/** Order = order shown to the AI. */
export const BUILTIN_SECTIONS = [
  hero,
  richtext,
  features,
  mediaText,
  gallery,
  cards,
  pricing,
  faq,
  testimonials,
  stats,
  cta,
  contact,
  map,
  postList,
  html,
] as const;

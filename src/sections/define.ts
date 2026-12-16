import { z } from "zod";

/**
 * A section type = one JSON shape the AI may produce + one Astro component in
 * template/src/components/sections/<Type>.astro (file name matches `type`, case-insensitive).
 */
export interface SectionDefinition<T extends string = string, S extends z.ZodObject = z.ZodObject> {
  type: T;
  /** One line for the AI: when to use it and which fields it takes. */
  doc: string;
  schema: S;
}

/** Fields every section accepts. */
export const common = {
  background: z.enum(["default", "muted", "primary", "dark"]).optional(),
  spacing: z.enum(["sm", "md", "lg"]).optional(),
  anchor: z.string().optional(),
  extraAnchors: z.array(z.string()).optional(),
  eyebrow: z.string().optional(),
  heading: z.string().optional(),
  intro: z.string().optional(),
  headAlign: z.enum(["left", "center"]).optional(),
};

export const Button = z.object({
  label: z.string(),
  href: z.string().optional(),
  style: z.enum(["primary", "secondary"]).optional(),
});

/** Helper with literal type inference. */
export function defineSection<const T extends string, F extends z.ZodRawShape>(type: T, doc: string, fields: F) {
  return { type, doc, schema: z.object({ type: z.literal(type), ...common, ...fields }) } satisfies SectionDefinition<T>;
}

import { z } from "zod";
import { BUILTIN_SECTIONS } from "./builtin.js";
import type { SectionDefinition } from "./define.js";

export { BUILTIN_SECTIONS } from "./builtin.js";
export { defineSection, type SectionDefinition } from "./define.js";

/** Typed union of the built-in sections. */
export const BuiltinSectionSchema = z.discriminatedUnion(
  "type",
  BUILTIN_SECTIONS.map((s) => s.schema) as unknown as [(typeof BUILTIN_SECTIONS)[number]["schema"], ...(typeof BUILTIN_SECTIONS)[number]["schema"][]],
);
export type SectionSpec = z.infer<typeof BuiltinSectionSchema>;

const custom = new Map<string, SectionDefinition>();

/**
 * Register an extra section type (e.g. from a plugin). Also add a matching
 * template/src/components/sections/<Type>.astro component to the template.
 */
export function registerSection(def: SectionDefinition): void {
  if (BUILTIN_SECTIONS.some((s) => s.type === def.type)) throw new Error(`Section "${def.type}" already exists`);
  custom.set(def.type, def);
}

export function allSections(): SectionDefinition[] {
  return [...BUILTIN_SECTIONS, ...custom.values()];
}

/** Validates built-in sections strictly and registered custom sections with their own schema; errors are detailed so the AI can fix them. */
export const SectionSchema = z.any().superRefine((v, ctx) => {
  const type = v && typeof v === "object" ? (v as { type?: unknown }).type : undefined;
  const def = allSections().find((s) => s.type === type);
  if (!def) {
    ctx.addIssue({
      code: "custom",
      message: `unknown section type "${String(type)}" (valid: ${allSections()
        .map((s) => s.type)
        .join(", ")})`,
    });
    return;
  }
  const r = def.schema.safeParse(v);
  if (!r.success) for (const i of r.error.issues) ctx.addIssue({ code: "custom", message: i.message, path: i.path as (string | number)[] });
}) as unknown as z.ZodType<SectionSpec>;

/** The section catalog given to the AI, generated from the registry. */
export function sectionCatalog(): string {
  return [
    'SECTION TYPES (use only these; every section accepts optional: background "default"|"muted"|"primary"|"dark", spacing "sm"|"md"|"lg", eyebrow, heading, intro, headAlign "left"|"center"):',
    ...allSections().map((s) => `- ${s.type}: ${s.doc}`),
  ].join("\n");
}

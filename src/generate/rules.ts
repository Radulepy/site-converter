import type { Block, CapturedPage } from "../capture/types.js";
import type { PageSpec, SectionSpec } from "./spec.js";

const ref = (b: Block) => `{{${b.id}}}`;
const refs = (bs: Block[]) => bs.map(ref).join("");

/**
 * Rule-based page builder: turns captured blocks into sections without AI.
 * Used in "No AI" mode and as a fallback when an AI answer cannot be used.
 */
export function rulesSpec(page: CapturedPage): PageSpec {
  const blocks = page.extract?.blocks || [];
  const bySection = new Map<number, Block[]>();
  for (const b of blocks) {
    if (!bySection.has(b.section)) bySection.set(b.section, []);
    bySection.get(b.section)!.push(b);
  }
  const sections: SectionSpec[] = [];
  let first = true;
  for (const [, bs] of [...bySection.entries()].sort((a, b) => a[0] - b[0])) {
    sections.push(...sectionsFor(bs, first, page));
    first = false;
  }
  if (!sections.length) sections.push({ type: "hero", variant: "simple", heading: page.title, align: "left" });
  return { sections };
}

function sectionsFor(bs: Block[], isFirst: boolean, page: CapturedPage): SectionSpec[] {
  const headings = bs.filter((b) => b.tag === "heading");
  const texts = bs.filter((b) => ["text", "list", "quote"].includes(b.tag));
  const images = bs.filter((b) => b.tag === "image");
  const bgs = bs.filter((b) => b.tag === "bg");
  const buttons = bs.filter((b) => b.tag === "button");
  const forms = bs.filter((b) => b.tag === "form");
  const tables = bs.filter((b) => b.tag === "table");
  const embeds = bs.filter((b) => b.tag === "embed");
  const captions = bs.filter((b) => b.tag === "caption");
  const out: SectionSpec[] = [];

  // A lone page title (themes often print the title in its own band)
  if (bs.length === 1 && headings.length === 1) {
    return [{ type: "hero", variant: "simple", heading: ref(headings[0]), align: "left", spacing: "sm", level: headings[0].level === 1 ? 1 : 2 }];
  }

  // Contact form (+ details, map)
  if (forms.length) {
    const map = embeds.find((e) => /google\.[a-z.]+\/maps|maps\.google/.test(e.src || ""));
    const h = headings[0];
    return [
      {
        type: "contact",
        heading: h ? ref(h) : undefined,
        text: texts.length ? refs(texts) : undefined,
        form: ref(forms[0]),
        submitLabel: forms[0].submitLabel,
        mapEmbed: map?.src,
      },
    ];
  }

  // Hero: text placed ON TOP of a large image/background (cover block), wherever it is in the section
  const inside = (b: Block, r: Block["rect"]) => {
    const cx = b.rect.x + b.rect.w / 2,
      cy = b.rect.y + b.rect.h / 2;
    return cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h;
  };
  const cover = [...bgs, ...images].find((i) => i.rect.w >= 320 && i.rect.h >= 220 && bs.some((b) => b.tag === "heading" && inside(b, i.rect)));
  if (cover) {
    const on = bs.filter((b) => b !== cover && b.tag !== "image" && b.tag !== "bg" && inside(b, cover.rect));
    const h = on.find((b) => b.tag === "heading")!;
    const before = bs.filter((b) => b.rect.y + b.rect.h <= cover.rect.y + 4 && b !== cover && !on.includes(b));
    const after = bs.filter((b) => b !== cover && !on.includes(b) && !before.includes(b));
    const pageW = 1366;
    const fullWidth = cover.rect.w > pageW * 0.85;
    const hero: SectionSpec = {
      type: "hero",
      variant: "cover",
      heading: ref(h),
      image: ref(cover),
      text:
        on
          .filter((b) => b.tag === "text")
          .map(ref)
          .join(" ") || undefined,
      buttons: on
        .filter((b) => b.tag === "button")
        .slice(0, 2)
        .map((b, i) => ({ label: ref(b), href: ref(b), style: i ? "secondary" : "primary" })),
      align: h.rect.x - cover.rect.x > cover.rect.w * 0.15 ? "center" : "left",
      level: isFirst && !before.some((b) => b.tag === "heading" && b.level === 1) ? 1 : 2,
    };
    if (!fullWidth) (hero as any).boxed = true;
    // parts of one original block sit close together: use tight spacing
    const tight = (xs: SectionSpec[]) => xs.map((x) => ({ ...x, spacing: (x as any).spacing || "sm" }) as SectionSpec);
    return [...(before.length ? tight(sectionsFor(before, isFirst, page)) : []), hero, ...(after.length ? tight(sectionsFor(after, false, page)) : [])];
  }

  // Hero: first visual band with a background / large image and a heading
  const big = [...bgs, ...images].find((i) => i.rect.w >= 900 && i.rect.h >= 250);
  if (big && headings.length && headings.length <= 2 && texts.length <= 3) {
    const h = headings[0];
    out.push({
      type: "hero",
      variant: "cover",
      heading: ref(h),
      image: ref(big),
      text: texts.length ? refs(texts.slice(0, 2)) : undefined,
      buttons: buttons.slice(0, 2).map((b, i) => ({ label: ref(b), href: ref(b), style: i ? "secondary" : "primary" })),
      align: h.rect.x + h.rect.w / 2 > 500 && h.rect.x + h.rect.w / 2 < 866 ? "center" : "left",
      level: h.level === 1 || isFirst ? 1 : 2,
    });
    return out.concat(restAfterHero(bs, [h, big, ...texts.slice(0, 2), ...buttons.slice(0, 2)]));
  }

  // Columns of features: several small headings each followed by text
  const small = headings.filter((h) => (h.level || 2) >= 3);
  if (small.length >= 3 && texts.length >= small.length - 1) {
    const rows = new Set(small.map((h) => Math.round(h.rect.y / 40)));
    if (rows.size <= Math.ceil(small.length / 2)) {
      const items = small.map((h) => {
        const after = bs.filter((b) => b.tag === "text" && b.rect.y > h.rect.y && Math.abs(b.rect.x - h.rect.x) < 30).sort((a, b) => a.rect.y - b.rect.y)[0];
        const img = images.find((i) => Math.abs(i.rect.x - h.rect.x) < 40 && i.rect.y < h.rect.y && h.rect.y - i.rect.y < 500);
        return { title: ref(h), text: after ? ref(after) : undefined, image: img ? ref(img) : undefined };
      });
      const top = headings.filter((h) => (h.level || 2) <= 2);
      out.push({ type: "features", heading: top[0] ? ref(top[0]) : undefined, columns: Math.min(4, small.length) as any, items });
      const used = new Set(
        [...small, ...top.slice(0, 1), ...items.map((i) => i.text).filter(Boolean)].map((x: any) => (typeof x === "string" ? x.slice(2, -2) : x.id)),
      );
      const left = images.filter((i) => !items.some((it) => it.image === ref(i)));
      if (left.length >= 2) out.push({ type: "gallery", images: left.map((i) => ({ src: ref(i), alt: i.alt || "" })) });
      const remaining = texts.filter((t) => !used.has(t.id));
      if (remaining.length) out.push({ type: "richtext", html: refs(remaining) });
      return out;
    }
  }

  // Gallery: mostly images
  if (images.length >= 2 && texts.length <= 1 && headings.length <= 1) {
    return [
      {
        type: "gallery",
        heading: headings[0] ? ref(headings[0]) : undefined,
        images: images.map((i) => ({
          src: ref(i),
          alt: i.alt || "",
          caption: captions.find((c) => c.rect.y > i.rect.y && c.rect.y - (i.rect.y + i.rect.h) < 60)?.text,
        })),
      },
    ];
  }

  // Media + text: one image beside text
  if (images.length === 1 && texts.length >= 1) {
    const img = images[0];
    const textX = texts[0].rect.x;
    if (Math.abs(img.rect.y - texts[0].rect.y) < 400 && Math.abs(img.rect.x - textX) > 200) {
      return [
        {
          type: "mediaText",
          heading: headings[0] ? ref(headings[0]) : undefined,
          html: refs(texts),
          image: ref(img),
          imageAlt: img.alt,
          imageSide: img.rect.x > textX ? "right" : "left",
          buttons: buttons.slice(0, 2).map((b, i) => ({ label: ref(b), href: ref(b), style: i ? "secondary" : "primary" })),
        },
      ];
    }
  }

  // Table → pricing table, otherwise generic rich text with everything in reading order
  if (tables.length && texts.length <= 2) {
    out.push({ type: "richtext", heading: headings[0] ? ref(headings[0]) : undefined, html: refs([...texts, ...tables]) });
    return out;
  }
  const flow = bs.filter((b) => ["heading", "text", "list", "quote", "table", "image", "caption", "embed"].includes(b.tag));
  if (flow.length) {
    const html = flow
      .map((b) => (b.tag === "embed" ? (b.src ? `<iframe src="${b.src}" loading="lazy" title="Embedded content"></iframe>` : "") : ref(b)))
      .join("");
    out.push({ type: "richtext", html });
    if (buttons.length)
      out.push({
        type: "cta",
        style: "boxed",
        buttons: buttons.slice(0, 2).map((b, i) => ({ label: ref(b), href: ref(b), style: i ? "secondary" : "primary" })),
      });
  }
  return out;
}

function restAfterHero(bs: Block[], used: Block[]): SectionSpec[] {
  const ids = new Set(used.map((b) => b.id));
  const rest = bs.filter((b) => !ids.has(b.id) && b.tag !== "bg");
  return rest.length ? sectionsFor(rest, false, {} as CapturedPage) : [];
}

import type { DesignTokens } from "../capture/types.js";

export function toHex(c?: string): string | undefined {
  if (!c) return undefined;
  if (/^#[0-9a-f]{3,8}$/i.test(c)) return c.toLowerCase();
  const m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?\s*\)/i.exec(c);
  if (!m) return undefined;
  if (m[4] !== undefined && Number(m[4]) < 0.1) return undefined; // transparent
  return "#" + [m[1], m[2], m[3]].map((v) => Math.round(Number(v)).toString(16).padStart(2, "0")).join("");
}

function rgb(hex: string): [number, number, number] {
  let h = hex.replace("#", "");
  if (h.length === 3)
    h = h
      .split("")
      .map((x) => x + x)
      .join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function mix(a: string, b: string, t: number): string {
  const A = rgb(a),
    B = rgb(b);
  return (
    "#" +
    A.map((v, i) =>
      Math.round(v + (B[i] - v) * t)
        .toString(16)
        .padStart(2, "0"),
    ).join("")
  );
}
const readableOn = (bg: string) => (luminance(bg) > 0.45 ? "#111111" : "#ffffff");

const GENERIC = new Set(["serif", "sans-serif", "monospace", "cursive", "system-ui", "ui-sans-serif", "ui-serif", "-apple-system"]);
export function primaryFamily(stack: string): string | undefined {
  const first = stack.split(",")[0]?.trim().replace(/["']/g, "");
  return first && !GENERIC.has(first) ? first : undefined;
}
export function fontStack(stack: string, fallbackSerif = false): string {
  const fam = primaryFamily(stack);
  const fallback = fallbackSerif ? "Georgia, 'Times New Roman', serif" : "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
  return fam ? `'${fam}', ${fallback}` : fallback;
}

/** Deterministic theme from captured computed styles (used directly in no-AI mode and as the AI's starting point). */
export function themeFromTokens(t?: DesignTokens) {
  const bg = toHex(t?.bgColor) || "#ffffff";
  const text = toHex(t?.textColor) || "#1c1917";
  const btn = toHex(t?.buttonBg);
  const link = toHex(t?.linkColor);
  const primary = btn && btn !== bg ? btn : link && link !== text ? link : "#1e3a5f";
  const headerBg = toHex(t?.headerBg) || bg;
  const footerBg = toHex(t?.footerBg) || "#1c1917";
  const dark = luminance(bg) < 0.25;
  return {
    colors: {
      bg,
      text,
      surface: dark ? mix(bg, "#ffffff", 0.06) : mix(bg, text, 0.04),
      muted: mix(text, bg, 0.35),
      primary,
      primaryText: toHex(t?.buttonText) || readableOn(primary),
      accent: link && link !== primary && link !== text ? link : mix(primary, dark ? "#ffffff" : "#000000", 0.2),
      border: mix(bg, text, 0.12),
      headerBg,
      headerText: toHex(t?.headerText) || readableOn(headerBg),
      footerBg,
      footerText: toHex(t?.footerText) || readableOn(footerBg),
    },
    fonts: {
      body: fontStack(t?.bodyFont || ""),
      heading: fontStack(t?.headingFont || t?.bodyFont || "", /serif/i.test(t?.headingFont || "") && !/sans/i.test(t?.headingFont || "")),
      faces: [] as { family: string; src: string; weight?: string; style?: string; format?: string }[],
    },
    radius: "8px",
    buttonRadius: t?.buttonRadius && t.buttonRadius !== "0px" ? (parseFloat(t.buttonRadius) > 100 ? "9999px" : t.buttonRadius) : "4px",
    maxWidth: t?.contentWidth && t.contentWidth > 400 ? `${Math.min(1320, Math.max(640, Math.round(t.contentWidth * 1.05 + 64)))}px` : "1180px",
    baseSize: t?.baseSize ? `${Math.min(20, Math.max(15, parseFloat(t.baseSize)))}px` : "17px",
    headingWeight: t?.headingWeight || "600",
    customCss: "",
  };
}
export type Theme = ReturnType<typeof themeFromTokens>;

/** WCAG contrast ratio between two colours (1–21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Move `fg` toward black or white (whichever contrasts with `bg`) until the ratio is reached. */
export function withContrast(fg: string, bg: string, min = 4.5): string {
  if (!/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(fg) || !/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(bg)) return fg;
  if (contrastRatio(fg, bg) >= min) return fg;
  const target = luminance(bg) > 0.18 ? "#000000" : "#ffffff";
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const c = mix(fg, target, t);
    if (contrastRatio(c, bg) >= min) return c;
  }
  return target;
}

/**
 * Readable text everywhere (WCAG AA, which Lighthouse checks): body text, secondary text, button text,
 * header and footer text. Brand colours (backgrounds, primary) never change; only text colours are adjusted.
 * Returns the names of the colours that were changed.
 */
export function ensureContrast(colors: Record<string, string>): string[] {
  const changed: string[] = [];
  const pairs: [fg: string, bg: string][] = [
    ["text", "bg"],
    ["muted", "bg"],
    ["primaryText", "primary"],
    ["headerText", "headerBg"],
    ["footerText", "footerBg"],
  ];
  for (const [fg, bg] of pairs) {
    if (!colors[fg] || !colors[bg]) continue;
    const fixed = withContrast(colors[fg], colors[bg]);
    if (fixed !== colors[fg]) {
      colors[fg] = fixed;
      changed.push(fg);
    }
  }
  return changed;
}

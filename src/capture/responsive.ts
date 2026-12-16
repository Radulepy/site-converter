/**
 * Responsiveness checks, the same for the original site and the new one:
 * - Reflow (WCAG 2.2 SC 1.4.10, AA): no horizontal scrolling at 320 CSS px wide.
 * - Target size (WCAG 2.2 SC 2.5.8, AA; Lighthouse "target-size"): at least 24×24 CSS px,
 *   or a 24 px circle around the target's centre that touches no other target. Links inside sentences are exempt.
 * - Viewport meta: width=device-width, initial-scale=1, zoom not blocked.
 * - Small text: share of text under 12 px (Lighthouse's former "font-size" heuristic; advisory only).
 * - Mobile content parity (Google mobile-first indexing): text visible on desktop should also be on mobile.
 */

export interface ResponsiveResult {
  width: number;
  viewport: { content: string; ok: boolean; problem?: string };
  /** px the page is wider than the screen (0 = fine) */
  overflowPx: number;
  /** elements sticking out of the screen (outermost only) */
  overflowing: string[];
  smallTargets: { what: string; w: number; h: number }[];
  smallTargetCount: number;
  /** % of visible text characters smaller than 12 px */
  smallTextPct: number;
}

/** Runs in the page (pass through inBrowser). Self-contained: no imports, no outer helpers. */
export function checkResponsive(): ResponsiveResult {
  const W = window.innerWidth;
  const describe = (el: Element) => {
    const e = el as HTMLElement;
    const cls = typeof e.className === "string" && e.className.trim() ? `.${e.className.trim().split(/\s+/).slice(0, 2).join(".")}` : "";
    const txt = (e.innerText || e.getAttribute("alt") || e.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 40);
    return `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}${cls}${txt ? ` "${txt}"` : ""}`;
  };
  const visible = (el: Element) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0.05 && r.width > 0 && r.height > 0;
  };

  // viewport meta
  const vp = document.querySelector('meta[name="viewport"]')?.getAttribute("content") || "";
  const vpl = vp.toLowerCase().replace(/\s+/g, "");
  let problem: string | undefined;
  if (!vp) problem = "missing <meta name=viewport>";
  else if (!vpl.includes("width=device-width")) problem = "viewport is not width=device-width";
  else if (/user-scalable=(no|0)/.test(vpl)) problem = "zoom is blocked (user-scalable=no)";
  else {
    const m = /maximum-scale=([\d.]+)/.exec(vpl);
    if (m && Number(m[1]) < 2) problem = `zoom is limited (maximum-scale=${m[1]})`;
  }

  // reflow / horizontal overflow
  const overflowPx = Math.max(0, document.documentElement.scrollWidth - W);
  const overflowing: string[] = [];
  if (overflowPx > 1) {
    const clips = (el: Element | null): boolean => {
      for (let p = el?.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox === "hidden" || ox === "auto" || ox === "scroll" || ox === "clip") return true;
      }
      return false;
    };
    const offenders = (Array.from(document.body.querySelectorAll("*")) as HTMLElement[]).filter((el) => {
      if (!visible(el) || getComputedStyle(el).position === "fixed") return false;
      const r = el.getBoundingClientRect();
      return r.right > W + 1 && r.left < W && !clips(el);
    });
    for (const el of offenders) {
      if (offenders.some((o) => o !== el && o.contains(el))) continue; // outermost only
      overflowing.push(describe(el));
      if (overflowing.length >= 6) break;
    }
  }

  // target size (WCAG 2.5.8)
  const targets = (
    Array.from(
      document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"]'),
    ) as HTMLElement[]
  ).filter((el) => visible(el) && !el.closest('[aria-hidden="true"]'));
  const inSentence = (el: HTMLElement) => {
    if (getComputedStyle(el).display !== "inline") return false;
    const block = el.closest("p, li, td, dd, figcaption, blockquote, label");
    if (!block) return false;
    const own = (el.innerText || "").length;
    return ((block as HTMLElement).innerText || "").replace(/\s+/g, " ").trim().length > own + 3;
  };
  const rects = targets.map((el) => el.getBoundingClientRect());
  const small = targets.map((el, i) => !inSentence(el) && (rects[i].width < 24 || rects[i].height < 24));
  const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const distToRect = (p: { x: number; y: number }, r: DOMRect) => {
    const dx = Math.max(r.left - p.x, 0, p.x - r.right);
    const dy = Math.max(r.top - p.y, 0, p.y - r.bottom);
    return Math.hypot(dx, dy);
  };
  const smallTargets: ResponsiveResult["smallTargets"] = [];
  let smallTargetCount = 0;
  targets.forEach((el, i) => {
    if (!small[i]) return;
    const c = centre(rects[i]);
    // spacing exception: the 24 px circle must not touch another target or another small target's circle
    const crowded = targets.some((_, j) => {
      if (j === i || el.contains(targets[j]) || targets[j].contains(el)) return false;
      if (small[j]) return Math.hypot(c.x - centre(rects[j]).x, c.y - centre(rects[j]).y) < 24;
      return distToRect(c, rects[j]) < 12;
    });
    if (!crowded) return;
    smallTargetCount++;
    if (smallTargets.length < 8) smallTargets.push({ what: describe(el), w: Math.round(rects[i].width), h: Math.round(rects[i].height) });
  });

  // small text
  let total = 0;
  let tiny = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const len = (n.textContent || "").trim().length;
    const parent = n.parentElement;
    if (!len || !parent || !visible(parent) || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(parent.tagName)) continue;
    total += len;
    if (parseFloat(getComputedStyle(parent).fontSize) < 12) tiny += len;
  }

  return {
    width: W,
    viewport: { content: vp, ok: !problem, problem },
    overflowPx,
    overflowing,
    smallTargets,
    smallTargetCount,
    smallTextPct: total ? Math.round((tiny / total) * 100) : 0,
  };
}

/** Runs in the page: which of these texts (from the desktop version) are not visible on this (mobile) page. */
export function hiddenTexts(texts: string[]): string[] {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 80);
  const visibleText = (document.body.innerText || "").toLowerCase().replace(/\s+/g, " ");
  return texts.filter((t) => t.trim().length > 20 && !visibleText.includes(norm(t)));
}

/** A one-line summary for reports. */
export function responsiveSummary(r: ResponsiveResult): string {
  const parts: string[] = [];
  if (!r.viewport.ok) parts.push(r.viewport.problem || "viewport");
  if (r.overflowPx > 1) parts.push(`${r.overflowPx}px wider than the screen`);
  if (r.smallTargetCount) parts.push(`${r.smallTargetCount} small tap targets`);
  if (r.smallTextPct >= 40) parts.push(`${r.smallTextPct}% of text under 12px`);
  return parts.length ? parts.join(", ") : "OK";
}

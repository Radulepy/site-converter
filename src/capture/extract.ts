import type { MenuItem } from "./types.js";
/**
 * Runs INSIDE the browser page (passed to page.evaluate). Must be self-contained.
 * Returns content blocks with stable ids, design tokens, navigation and footer.
 */
export function extractPage(pageIndex: number) {
  const _W = window as any;
  const doc = document;
  const abs = (u?: string | null) => {
    try {
      return u ? new URL(u, location.href).href : undefined;
    } catch {
      return undefined;
    }
  };
  const clean = (s?: string | null) => (s || "").replace(/\s+/g, " ").trim();
  const isVisible = (el: Element) => {
    const r = (el as HTMLElement).getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 2 && r.height > 2 && cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
  };
  const rectOf = (el: Element) => {
    const r = (el as HTMLElement).getBoundingClientRect();
    return { x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) };
  };
  const ALLOWED = new Set([
    "A",
    "STRONG",
    "B",
    "EM",
    "I",
    "BR",
    "UL",
    "OL",
    "LI",
    "P",
    "TABLE",
    "THEAD",
    "TBODY",
    "TR",
    "TH",
    "TD",
    "SPAN",
    "SUP",
    "SUB",
    "CODE",
    "H3",
    "H4",
    "BLOCKQUOTE",
    "CITE",
  ]);
  const sanitize = (el: Element): string => {
    const out = (node: Node): string => {
      if (node.nodeType === 3) return (node.textContent || "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);
      if (node.nodeType !== 1) return "";
      const e = node as HTMLElement;
      const inner = Array.from(e.childNodes).map(out).join("");
      if (!ALLOWED.has(e.tagName)) return inner;
      const tag = e.tagName.toLowerCase();
      if (tag === "span") return inner;
      if (tag === "a") {
        const href = e.getAttribute("href");
        return `<a href="${(abs(href) || "#").replace(/"/g, "&quot;")}">${inner}</a>`;
      }
      if (tag === "br") return "<br>";
      return `<${tag}>${inner}</${tag}>`;
    };
    return Array.from(el.childNodes).map(out).join("").replace(/\s+/g, " ").trim();
  };
  const bgUrl = (el: Element) => {
    const m = /url\(["']?([^"')]+)["']?\)/.exec(getComputedStyle(el).backgroundImage || "");
    return m ? abs(m[1]) : undefined;
  };
  const imgSrc = (img: HTMLImageElement) => {
    const srcset = img.getAttribute("srcset");
    if (srcset) {
      const best = srcset
        .split(",")
        .map((s) => s.trim().split(/\s+/))
        .map(([u, w]) => ({ u, w: parseInt(w, 10) || 0 }))
        .sort((a, b) => b.w - a.w)[0];
      if (best?.u) return abs(best.u);
    }
    return abs(img.currentSrc || img.getAttribute("data-src") || img.getAttribute("data-lazy-src") || img.src);
  };

  // --- regions
  const header = doc.querySelector("header, [role=banner], .site-header, #masthead, .elementor-location-header") as HTMLElement | null;
  const footer = (Array.from(doc.querySelectorAll("footer, [role=contentinfo], .site-footer, #colophon, .elementor-location-footer")).pop() ||
    null) as HTMLElement | null;
  let root = (doc.querySelector("main, [role=main], #main, .site-main, #content, #primary, .entry-content") || doc.body) as HTMLElement;
  // descend through single-child wrappers
  for (let i = 0; i < 6; i++) {
    const kids = Array.from(root.children).filter((k) => isVisible(k) && !["SCRIPT", "STYLE", "NOSCRIPT"].includes(k.tagName));
    if (kids.length === 1 && kids[0].children.length > 0) root = kids[0] as HTMLElement;
    else break;
  }
  const inChrome = (el: Element) => header?.contains(el) || footer?.contains(el);
  let sections = Array.from(root.children).filter((k) => isVisible(k) && !inChrome(k) && !["SCRIPT", "STYLE", "NOSCRIPT", "LINK", "META"].includes(k.tagName));
  if (root === doc.body) sections = sections.filter((s) => s !== header && s !== footer && !(header && s.contains(header)) && !(footer && s.contains(footer)));
  if (!sections.length) sections = [root];

  // --- blocks
  const blocks: any[] = [];
  let consumed = false; // set when the current element's subtree was captured as one block
  let n = 0;
  const id = () => `p${pageIndex}.b${++n}`;
  const isButtonLike = (a: HTMLElement) => {
    const cls = (a.className && typeof a.className === "string" ? a.className : "").toLowerCase();
    if (/\b(btn|button|wp-block-button__link|elementor-button|et_pb_button|cta)\b/.test(cls)) return true;
    const cs = getComputedStyle(a);
    const bg = cs.backgroundColor;
    const hasBg = bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent";
    return !!hasBg && parseFloat(cs.paddingLeft) >= 8 && a.getBoundingClientRect().height >= 28;
  };
  sections.forEach((sec, si) => {
    const secBg = bgUrl(sec);
    if (secBg && (sec as HTMLElement).getBoundingClientRect().height > 150) blocks.push({ id: id(), section: si, tag: "bg", src: secBg, rect: rectOf(sec) });
    const walker = doc.createTreeWalker(sec, NodeFilter.SHOW_ELEMENT);
    let node: Element | null = sec;
    while (node) {
      const el = node as HTMLElement;
      consumed = false;
      if (isVisible(el) && !inChrome(el)) {
        const t = el.tagName;
        if (/^H[1-6]$/.test(t)) {
          const text = clean(el.innerText);
          if (text) {
            blocks.push({ id: id(), section: si, tag: "heading", level: +t[1], text, rect: rectOf(el) });
            consumed = true;
          }
        } else if (t === "P") {
          const text = clean(el.innerText);
          if (text) {
            blocks.push({ id: id(), section: si, tag: "text", text, html: sanitize(el), rect: rectOf(el) });
            consumed = true;
          }
        } else if (t === "UL" || t === "OL") {
          if (!el.closest("nav")) {
            const text = clean(el.innerText);
            if (text) {
              blocks.push({ id: id(), section: si, tag: "list", text, html: `<${t.toLowerCase()}>${sanitize(el)}</${t.toLowerCase()}>`, rect: rectOf(el) });
              consumed = true;
            }
          }
        } else if (t === "BLOCKQUOTE") {
          blocks.push({ id: id(), section: si, tag: "quote", text: clean(el.innerText), html: sanitize(el), rect: rectOf(el) });
          consumed = true;
        } else if (t === "TABLE") {
          blocks.push({
            id: id(),
            section: si,
            tag: "table",
            text: clean(el.innerText).slice(0, 400),
            html: `<table>${sanitize(el)}</table>`,
            rect: rectOf(el),
          });
          consumed = true;
        } else if (t === "IMG") {
          const im = el as HTMLImageElement;
          const r = im.getBoundingClientRect();
          if (r.width >= 40 && r.height >= 30) blocks.push({ id: id(), section: si, tag: "image", src: imgSrc(im), alt: im.alt || "", rect: rectOf(el) });
        } else if (t === "FIGCAPTION") {
          const text = clean(el.innerText);
          if (text) {
            blocks.push({ id: id(), section: si, tag: "caption", text, rect: rectOf(el) });
            consumed = true;
          }
        } else if (t === "IFRAME") {
          blocks.push({ id: id(), section: si, tag: "embed", src: abs(el.getAttribute("src")), rect: rectOf(el) });
        } else if (t === "FORM") {
          const fields = Array.from(el.querySelectorAll("input, textarea, select"))
            .filter((f) => {
              const ty = (f as HTMLInputElement).type;
              return !["hidden", "submit", "button", "reset", "image"].includes(ty) && isVisible(f);
            })
            .map((f) => {
              const fe = f as HTMLInputElement;
              const lab = (fe.id && doc.querySelector(`label[for="${CSS.escape(fe.id)}"]`)) || fe.closest("label");
              const labelText = clean(lab ? (lab as HTMLElement).innerText : "") || fe.getAttribute("aria-label") || fe.placeholder || fe.name;
              return {
                name: fe.name || labelText.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
                label: labelText,
                type: f.tagName === "TEXTAREA" ? "textarea" : f.tagName === "SELECT" ? "select" : fe.type || "text",
                required: fe.required,
                placeholder: fe.placeholder || undefined,
                options: f.tagName === "SELECT" ? Array.from((f as HTMLSelectElement).options).map((o) => o.text) : undefined,
              };
            });
          const submit = el.querySelector("button[type=submit], input[type=submit], button:not([type])") as HTMLInputElement | null;
          blocks.push({ id: id(), section: si, tag: "form", fields, submitLabel: clean(submit?.innerText || submit?.value) || undefined, rect: rectOf(el) });
          consumed = true;
        } else if (t === "A") {
          const text = clean(el.innerText);
          if (text && isButtonLike(el)) {
            blocks.push({ id: id(), section: si, tag: "button", text, href: abs(el.getAttribute("href")), rect: rectOf(el) });
            consumed = true;
          }
        } else if (t === "BUTTON" && !el.closest("form")) {
          const text = clean(el.innerText);
          if (text) blocks.push({ id: id(), section: si, tag: "button", text, rect: rectOf(el) });
        } else if (t === "DIV" || t === "SECTION" || t === "FIGURE") {
          const bg = bgUrl(el);
          if (bg && el.getBoundingClientRect().height > 120 && el !== sec) blocks.push({ id: id(), section: si, tag: "bg", src: bg, rect: rectOf(el) });
          // loose text directly inside divs (common in page builders)
          const own = Array.from(el.childNodes)
            .filter((c) => c.nodeType === 3)
            .map((c) => clean(c.textContent))
            .join(" ")
            .trim();
          if (own.length > 25) blocks.push({ id: id(), section: si, tag: "text", text: own, html: own, rect: rectOf(el) });
        }
      }
      if (!consumed) {
        node = walker.nextNode() as Element | null;
      } else {
        // skip the captured element's children: go to next sibling, or up and to the parent's sibling
        let nxt = walker.nextSibling() as Element | null;
        while (!nxt) {
          const up = walker.parentNode() as Element | null;
          if (!up || up === sec) break;
          nxt = walker.nextSibling() as Element | null;
        }
        node = nxt;
      }
    }
  });

  // --- tokens
  const cs = (el: Element | null) => (el ? getComputedStyle(el) : null);
  const body = cs(doc.body)!;
  const h = doc.querySelector("main h1, main h2, h1, h2");
  const hs = cs(h);
  const link = Array.from(root.querySelectorAll("a")).find((a) => !isButtonLike(a as HTMLElement) && isVisible(a));
  const btn = (Array.from(doc.querySelectorAll("a, button")) as HTMLElement[]).find((a) => isVisible(a) && !inChrome(a) && isButtonLike(a));
  const bs = cs(btn || null);
  const opaque = (el: Element | null): string => {
    let e: Element | null = el;
    while (e) {
      const bg = getComputedStyle(e).backgroundColor;
      if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") return bg;
      e = e.parentElement;
    }
    return "rgb(255, 255, 255)";
  };
  const widest =
    (Array.from(root.querySelectorAll("p")) as HTMLElement[])
      .filter(isVisible)
      .map((p) => p.getBoundingClientRect().width)
      .sort((a, b) => b - a)[0] || 0;
  const fontFaces: any[] = [];
  for (const sheet of Array.from(doc.styleSheets)) {
    let rules: CSSRuleList | undefined;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const r of Array.from(rules || [])) {
      if (r instanceof CSSFontFaceRule) {
        const st = r.style;
        const src = st.getPropertyValue("src");
        const urls = Array.from(src.matchAll(/url\(["']?([^"')]+)["']?\)\s*(?:format\(["']?([^"')]+)["']?\))?/g));
        const pick = urls.find((u) => /woff2/.test(u[2] || u[1])) || urls[0];
        if (pick)
          fontFaces.push({
            family: st.getPropertyValue("font-family").replace(/["']/g, "").trim(),
            src: new URL(pick[1], sheet.href || location.href).href,
            weight: st.getPropertyValue("font-weight") || "400",
            style: st.getPropertyValue("font-style") || "normal",
            format: pick[2] || "woff2",
          });
      }
    }
  }
  const hdr = header ? cs(header) : null;
  const ftr = footer ? cs(footer) : null;
  const tokens = {
    bodyFont: body.fontFamily,
    headingFont: hs?.fontFamily || body.fontFamily,
    textColor: body.color,
    bgColor: opaque(doc.body),
    headingColor: hs?.color || body.color,
    headingWeight: hs?.fontWeight || "600",
    linkColor: link ? getComputedStyle(link).color : body.color,
    buttonBg: bs?.backgroundColor,
    buttonText: bs?.color,
    buttonRadius: bs?.borderTopLeftRadius,
    headerBg: header ? opaque(header) : opaque(doc.body),
    headerText: hdr?.color || body.color,
    footerBg: footer ? opaque(footer) : opaque(doc.body),
    footerText: ftr?.color || body.color,
    baseSize: body.fontSize,
    contentWidth: Math.round(widest),
    fontFaces,
  };

  // --- nav, logo, footer
  const navRoot = (header?.querySelector("nav") || doc.querySelector("nav")) as HTMLElement | null;
  const nav: { label: string; href: string }[] = [];
  if (navRoot) {
    for (const a of Array.from(navRoot.querySelectorAll("a")) as HTMLAnchorElement[]) {
      const label = clean(a.innerText || a.getAttribute("aria-label"));
      const href = abs(a.getAttribute("href"));
      // top-level items only (skip submenus)
      const depth = (() => {
        let d = 0,
          e: Element | null = a.parentElement;
        while (e && e !== navRoot) {
          if (e.tagName === "UL" || e.tagName === "OL") d++;
          e = e.parentElement;
        }
        return d;
      })();
      if (label && href && depth <= 1 && !nav.some((n) => n.href === href && n.label === label) && nav.length < 12) nav.push({ label, href });
    }
  }
  const logoImg = header?.querySelector("img") as HTMLImageElement | null;
  const siteTitleEl = header?.querySelector(".site-title, .wp-block-site-title, .logo, [class*=site-title], [class*=logo]") as HTMLElement | null;
  const footerLinks = footer
    ? (Array.from(footer.querySelectorAll("a")) as HTMLAnchorElement[])
        .map((a) => ({ label: clean(a.innerText), href: abs(a.getAttribute("href")) || "" }))
        .filter((l) => l.label && l.href)
        .slice(0, 20)
    : [];
  // --- every link on the page and where it sits (for the site's link graph / knowledge tree)
  const areaOf = (el: Element): string => {
    if (footer?.contains(el)) return "footer";
    if (el.closest("nav, [role=navigation]")) return header?.contains(el) || !el.closest("main, article, [role=main]") ? "nav" : "content";
    if (header?.contains(el)) return "header";
    if (el.closest("aside, [role=complementary]")) return "aside";
    return "content";
  };
  const links: { href: string; text: string; area: string }[] = [];
  const seenLinks = new Set<string>();
  for (const a of Array.from(doc.querySelectorAll("a[href]")) as HTMLAnchorElement[]) {
    const raw = (a.getAttribute("href") || "").trim();
    if (!raw || raw === "#" || /^(javascript|mailto|tel|sms|data):/i.test(raw)) continue;
    const href = abs(raw);
    if (!href) continue;
    const area = areaOf(a);
    const key = `${area}|${href}`;
    if (seenLinks.has(key)) continue;
    seenLinks.add(key);
    const img = a.querySelector("img") as HTMLImageElement | null;
    links.push({ href, text: clean(a.innerText || a.getAttribute("aria-label") || a.title || img?.alt).slice(0, 120), area });
    if (links.length >= 800) break;
  }

  // --- anchors: element ids that in-page links point to (one-page sites), plus section ids
  const anchors: { id: string; y: number; linked: boolean }[] = [];
  const addAnchor = (idv: string, el: Element | null, linked: boolean) => {
    if (!idv || !el || anchors.some((x) => x.id === idv)) return;
    anchors.push({ id: idv, y: rectOf(el).y, linked });
  };
  for (const a of Array.from(doc.querySelectorAll("a[href*='#']")) as HTMLAnchorElement[]) {
    try {
      const u = new URL(a.getAttribute("href") || "", location.href);
      if (u.hash.length < 2 || u.pathname !== location.pathname) continue;
      const h = decodeURIComponent(u.hash.slice(1));
      addAnchor(h, doc.getElementById(h) || doc.getElementsByName(h)[0] || null, true);
    } catch {
      /* bad href */
    }
  }
  sections.forEach((sec) => addAnchor((sec as HTMLElement).id, sec, false));

  // --- full menu tree (submenus included), for the knowledge tree
  const menuOf = (list: Element | null, depth: number): MenuItem[] =>
    !list || depth > 3
      ? []
      : (Array.from(list.children).filter((li) => li.tagName === "LI") as HTMLElement[])
          .map((li) => {
            const a = li.querySelector("a") as HTMLAnchorElement | null;
            return {
              label: clean(a?.innerText || a?.getAttribute("aria-label")),
              href: abs(a?.getAttribute("href")) || "",
              children: menuOf(li.querySelector("ul, ol"), depth + 1),
            };
          })
          .filter((m) => m.label);
  const menu = navRoot ? menuOf(navRoot.querySelector("ul, ol"), 0) : [];

  // --- footer, exactly: lines as shown (legal notices, company details), HTML, and linked badges (e.g. ANPC SAL)
  const footerLines = footer
    ? footer.innerText
        .split(/\n+/)
        .map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim())
        .filter(Boolean)
        .slice(0, 120)
    : [];
  const footerBadges = footer
    ? (Array.from(footer.querySelectorAll("a img")) as HTMLImageElement[])
        .map((img) => {
          const r = img.getBoundingClientRect();
          return {
            href: abs(img.closest("a")?.getAttribute("href")) || "",
            src: imgSrc(img) || "",
            alt: img.alt || "",
            w: Math.round(r.width),
            h: Math.round(r.height),
          };
        })
        .filter((b) => b.href && b.src)
        .slice(0, 16)
    : [];

  const meta = (sel: string) => doc.querySelector(sel)?.getAttribute("content") || "";
  const hints: string[] = [];
  const htmlStr = doc.documentElement.outerHTML.slice(0, 400000);
  if (/wp-content|wp-includes/.test(htmlStr)) hints.push("wordpress");
  if (/class="[^"]*\belementor-(section|element|widget|kit|page)\b|\/plugins\/elementor\//.test(htmlStr)) hints.push("elementor");
  if (/class="[^"]*\bet_pb_(section|row|module)|\/themes\/Divi\//.test(htmlStr)) hints.push("divi");
  if (/class="[^"]*\bvc_row\b|\/plugins\/js_composer\//.test(htmlStr)) hints.push("wpbakery");
  if (/wp-block-/.test(htmlStr)) hints.push("gutenberg");
  if (/static\.wixstatic\.com|parastorage\.com/.test(htmlStr)) hints.push("wix");
  if (/static1\.squarespace\.com|SQUARESPACE_CONTEXT/.test(htmlStr)) hints.push("squarespace");
  if (/data-wf-site|website-files\.com/.test(htmlStr)) hints.push("webflow");
  if (/hs-scripts\.com|hubfs|hs_cos_wrapper/.test(htmlStr)) hints.push("hubspot");
  if (/cdn\.shopify\.com/.test(htmlStr)) hints.push("shopify");
  if (/__NEXT_DATA__/.test(htmlStr)) hints.push("nextjs");
  if (/\/plugins\/woocommerce\/|class="[^"]*\bwoocommerce\b/.test(htmlStr)) hints.push("woocommerce");
  if (/framerusercontent\.com/.test(htmlStr)) hints.push("framer");

  return {
    url: location.href,
    title: doc.title,
    description: meta('meta[name="description"]') || meta('meta[property="og:description"]'),
    ogImage: abs(meta('meta[property="og:image"]')) || undefined,
    canonical: abs(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")),
    lang: doc.documentElement.lang || "en",
    favicon: abs(doc.querySelector('link[rel~="icon"]')?.getAttribute("href")),
    generator: meta('meta[name="generator"]'),
    nav,
    logo: logoImg ? { src: imgSrc(logoImg), text: logoImg.alt } : siteTitleEl ? { text: clean(siteTitleEl.innerText) } : undefined,
    siteTitle: siteTitleEl ? clean(siteTitleEl.innerText) : undefined,
    footer: {
      text: footer ? clean(footer.innerText).slice(0, 600) : "",
      links: footerLinks,
      lines: footerLines,
      html: footer && footer.innerHTML.length < 200000 ? sanitize(footer) : "",
      badges: footerBadges,
    },
    links,
    anchors,
    menu,
    viewport: meta('meta[name="viewport"]'),
    blocks,
    sectionCount: sections.length,
    mainHtml: root.innerHTML.length < 300000 ? sanitize(root) : "",
    tokens,
    docHeight: Math.round(doc.documentElement.scrollHeight),
    bodyClass: doc.body.className || "",
    hints,
  };
}

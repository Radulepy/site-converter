import type { Page, Request } from "playwright-core";

/** What a page costs the visitor: bytes over the network, requests, and which other companies it contacts. */
export interface PageWeight {
  /** Transferred bytes (compressed, as sent over the network), headers included */
  bytes: number;
  requests: number;
  /** Hosts other than the site's own (fonts, analytics, chat widgets, ads…) */
  thirdParties: string[];
}

export interface Tracker {
  name: string;
  /** Measurement / container id when visible in the request (e.g. G-XXXX, GTM-XXXX) */
  id?: string;
}

const TRACKERS: [RegExp, string][] = [
  [/(^|\.)google-analytics\.com$|(^|\.)analytics\.google\.com$/, "Google Analytics"],
  [/(^|\.)googletagmanager\.com$/, "Google Tag Manager"],
  [/(^|\.)doubleclick\.net$|(^|\.)googlesyndication\.com$|(^|\.)googleadservices\.com$/, "Google Ads"],
  [/(^|\.)connect\.facebook\.net$|(^|\.)facebook\.com$/, "Meta Pixel"],
  [/(^|\.)hotjar\.com$/, "Hotjar"],
  [/(^|\.)clarity\.ms$/, "Microsoft Clarity"],
  [/(^|\.)licdn\.com$|(^|\.)ads\.linkedin\.com$/, "LinkedIn Insight"],
  [/(^|\.)analytics\.tiktok\.com$/, "TikTok Pixel"],
  [/(^|\.)matomo\.cloud$/, "Matomo"],
  [/(^|\.)plausible\.io$/, "Plausible"],
  [/(^|\.)umami\.is$/, "Umami"],
  [/(^|\.)cloudflareinsights\.com$/, "Cloudflare Web Analytics"],
];

/** Cookieless analytics that can be kept on the new site without a consent banner. */
export const PRIVACY_FRIENDLY = new Set(["Plausible", "Umami", "Cloudflare Web Analytics", "Matomo"]);

function sameSite(host: string, siteHost: string): boolean {
  const base = (h: string) => h.replace(/^www\./, "");
  return base(host) === base(siteHost) || host.endsWith(`.${base(siteHost)}`);
}

/**
 * Start counting a page's network use. Call before page.goto(); stop() after the page settled
 * (scrolled, screenshotted) so lazy-loaded images are included.
 */
export function trackWeight(page: Page, siteHost: string) {
  let bytes = 0;
  let requests = 0;
  const urls: string[] = [];
  const pending: Promise<void>[] = [];
  const onFinished = (req: Request) => {
    requests++;
    urls.push(req.url());
    pending.push(
      req
        .sizes()
        .then((s) => {
          bytes += Math.max(0, s.responseBodySize) + Math.max(0, s.responseHeadersSize);
        })
        .catch(() => {}),
    );
  };
  page.on("requestfinished", onFinished);
  return {
    async stop(): Promise<PageWeight & { urls: string[] }> {
      page.off("requestfinished", onFinished);
      await Promise.all(pending);
      const hosts = new Set<string>();
      for (const u of urls) {
        try {
          const h = new URL(u).hostname;
          if (h && !sameSite(h, siteHost)) hosts.add(h);
        } catch {
          /* data: urls */
        }
      }
      return { bytes, requests, thirdParties: [...hosts].sort(), urls };
    },
  };
}

/** Analytics, ads and tracking pixels seen in a page's requests. */
export function detectTrackers(urls: string[]): Tracker[] {
  const found = new Map<string, Tracker>();
  for (const u of urls) {
    let host = "";
    try {
      host = new URL(u).hostname;
    } catch {
      continue;
    }
    for (const [re, name] of TRACKERS) {
      if (!re.test(host)) continue;
      const id = /[?&](?:id|tid)=((?:G|GTM|UA|AW)-[A-Z0-9-]+)/i.exec(u)?.[1];
      const prev = found.get(name);
      if (!prev || (!prev.id && id)) found.set(name, { name, id });
    }
  }
  return [...found.values()];
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

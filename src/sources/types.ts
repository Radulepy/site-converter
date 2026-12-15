/** One piece of content read from a platform's API (page, post, custom type…). */
export interface SourceItem {
  /** Platform type, e.g. "page", "post", "product". "post" items use the article layout. */
  type: string;
  id: string | number;
  /** Public URL */
  link: string;
  slug: string;
  title: string;
  date?: string;
  modified?: string;
  /** Clean HTML of the main content */
  contentHtml: string;
  excerpt?: string;
  featuredImage?: string;
  author?: string;
  categories: string[];
  tags: string[];
  seoTitle?: string;
  seoDescription?: string;
  ogImage?: string;
}

export interface SourceResult {
  /** Platform name shown to the user */
  platform: string;
  name?: string;
  description?: string;
  items: SourceItem[];
  skipped: { url: string; reason: string }[];
}

/**
 * A platform adapter that reads exact content from a site's API (better than scraping).
 * The browser crawl always runs too: adapters only add accurate content, dates, categories and posts.
 *
 * To add one (Ghost, Squarespace, Webflow CMS…): create src/sources/<id>.ts exporting a SourceAdapter,
 * add it to src/sources/index.ts, or call registerSource() from a plugin.
 */
export interface SourceAdapter {
  id: string;
  label: string;
  /** Cheap check: is this site running on the platform with a readable API? */
  detect(origin: string): Promise<boolean>;
  /** Read up to `maxItems` public items. Must never throw for one bad item: report it in `skipped`. */
  read(origin: string, opts: { maxItems: number }): Promise<SourceResult>;
}

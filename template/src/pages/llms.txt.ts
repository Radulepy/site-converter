import type { APIRoute } from "astro";
import { site, pages, absoluteUrl } from "../lib/data";
// llms.txt: a plain-text map of the site for AI assistants (GEO). See https://llmstxt.org
export const GET: APIRoute = () => {
  const main = pages.filter((p) => p.kind !== "post" && !p.noindex);
  const blog = pages.filter((p) => p.kind === "post" && !p.noindex).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const line = (p: any) => `- [${p.title}](${absoluteUrl(p.path)})${p.description ? `: ${p.description}` : ""}`;
  const b = site.business || {};
  const contact = [b.phone && `Phone: ${b.phone}`, b.email && `Email: ${b.email}`, b.address && `Address: ${String(b.address).replace(/<[^>]+>/g, " ")}`].filter(Boolean).join("\n");
  const body = `# ${site.name}\n\n> ${site.description || ""}\n\n${contact ? contact + "\n\n" : ""}## Pages\n\n${main.map(line).join("\n")}\n${blog.length ? `\n## Articles\n\n${blog.map(line).join("\n")}\n` : ""}`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};

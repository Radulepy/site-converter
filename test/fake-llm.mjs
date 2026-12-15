#!/usr/bin/env node
// A fake OpenAI-compatible LLM server for testing the AI code path without API keys.
// Usage: node test/fake-llm.mjs [port]   → then use provider "local" with baseURL http://127.0.0.1:<port>/v1
import http from "node:http";

const port = Number(process.argv[2] || 11999);
const stats = { calls: 0, images: 0, byTask: {} };

function reply(system, userText) {
  if (system.includes("analysing an existing website")) {
    return {
      siteName: "Psiholog Test Praxis",
      description: "Psiholog vorbitor de limba română în Augsburg.",
      business: { type: "Psychologist", name: "Psiholog Test Praxis", phone: "+49 821 000000", email: "contact@example.com" },
      nav: [
        { label: "Acasă", href: "/" },
        { label: "Despre mine", href: "/despre/" },
        { label: "Blog", href: "/blog/" },
        { label: "Contact", href: "/contact/" },
      ],
      footer: { text: "Cabinet de psihologie în Augsburg", links: [{ label: "Contact", href: "/contact/" }] },
      theme: {
        colors: {
          bg: "#ffffff",
          surface: "#f5f5f4",
          text: "#111111",
          muted: "#555555",
          primary: "#111111",
          primaryText: "#ffffff",
          accent: "#1e3a5f",
          border: "#e5e5e5",
          headerBg: "#ffffff",
          headerText: "#111111",
          footerBg: "#ffffff",
          footerText: "#111111",
        },
        buttonRadius: "9999px",
        headingWeight: "400",
      },
    };
  }
  const ids = [...userText.matchAll(/^(p\d+\.b\d+) \| s\d+ \| (\w+)/gm)].map((m) => ({ id: m[1], tag: m[2] }));
  const heading = ids.find((b) => b.tag === "heading");
  const texts = ids.filter((b) => b.tag === "text" || b.tag === "list");
  const image = ids.find((b) => b.tag === "image" || b.tag === "bg");
  const form = ids.find((b) => b.tag === "form");
  const sections = [];
  if (heading)
    sections.push({
      type: "hero",
      variant: image ? "cover" : "simple",
      heading: `{{${heading.id}}}`,
      image: image ? `{{${image.id}}}` : undefined,
      boxed: true,
    });
  if (texts.length) sections.push({ type: "richtext", html: texts.map((t) => `{{${t.id}}}`).join("") });
  if (form) sections.push({ type: "contact", form: `{{${form.id}}}`, heading: "Scrie-mi" });
  if (system.includes("comparing an ORIGINAL web page")) return { sections, changes: ["tightened hero spacing"], pageCss: ".hero-boxed{min-height:300px}" };
  if (system.includes("editing a static website")) {
    return { site: { theme: { colors: { primary: "#7c3aed" } } }, summary: "Changed the main colour to purple." };
  }
  return { sections: sections.length ? sections : [{ type: "html", html: "<p>empty</p>" }], notes: ["fake"] };
}

http
  .createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      if (req.url === "/stats") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(stats));
        return;
      }
      let j = {};
      try {
        j = JSON.parse(body || "{}");
      } catch {}
      const msgs = j.messages || [];
      const system = msgs
        .filter((m) => m.role === "system")
        .map((m) => (typeof m.content === "string" ? m.content : m.content.map((c) => c.text || "").join("")))
        .join("\n");
      const user = msgs
        .filter((m) => m.role === "user")
        .map((m) =>
          typeof m.content === "string"
            ? m.content
            : m.content
                .map((c) => {
                  if (c.type === "image_url") stats.images++;
                  return c.text || "";
                })
                .join("\n"),
        )
        .join("\n");
      stats.calls++;
      const isPing = /single word OK/.test(user);
      const out = isPing ? "OK" : "```json\n" + JSON.stringify(reply(system, user), null, 1) + "\n```";
      const task = isPing ? "ping" : system.slice(0, 40);
      stats.byTask[task] = (stats.byTask[task] || 0) + 1;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          id: "fake-" + stats.calls,
          object: "chat.completion",
          created: Math.floor(Date.now() / 1000),
          model: j.model || "fake",
          choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: out } }],
          usage: { prompt_tokens: Math.ceil((system.length + user.length) / 4) + 1500, completion_tokens: Math.ceil(out.length / 4), total_tokens: 0 },
        }),
      );
    });
  })
  .listen(port, "127.0.0.1", () => console.log(`fake LLM on http://127.0.0.1:${port}/v1`));

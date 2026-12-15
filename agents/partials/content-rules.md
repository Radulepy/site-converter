<!--
  Shared rules included in agents with {{> content-rules}}.
  They protect the site's real content: the AI designs layouts, it never writes the texts.
-->
CONTENT RULES (critical):
- Never invent, rewrite, translate or summarise the site's content. Copy it by REFERENCE.
- Reference captured blocks with {{blockId}} placeholders, e.g. "heading": "{{p0.b3}}", "image": "{{p0.b2}}", "html": "{{p0.b7}}{{p0.b8}}".
  - A text/list/quote/table block reference inserts its HTML; a heading reference inserts its text; an image/bg reference inserts its file path.
  - A form block reference in contact.form inserts the original form fields.
- Literal text is allowed ONLY for tiny UI labels that are visible in the screenshots but missing from the blocks (e.g. a button label). Never for paragraphs.
- Keep every piece of visible main content: each block should be used once (decorative duplicates may be skipped).
- Links: keep internal links as site-relative paths ("/contact/"). Keep external links as they are.

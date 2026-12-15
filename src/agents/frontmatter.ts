/**
 * Minimal front-matter for agent files: flat `key: value` lines between `---` markers, `#` comments.
 * Deliberately tiny (no YAML dependency): agents only need strings, numbers and booleans.
 */

export type FrontValue = string | number | boolean | undefined;

export interface ParsedFile {
  data: Record<string, FrontValue>;
  body: string;
  /** false when the file has no front-matter block */
  hasFrontmatter: boolean;
}

const FENCE = /^---\s*$/;

function parseValue(raw: string): FrontValue {
  let v = raw.trim();
  // inline comment: "model: x # cheap" (a '#' preceded by whitespace)
  const hash = v.search(/\s#/);
  if (hash >= 0 && !/^["']/.test(v)) v = v.slice(0, hash).trim();
  if (v === "" || v === "~" || v === "null") return undefined;
  if (/^(["']).*\1$/.test(v)) return v.slice(1, -1);
  if (v === "true") return true;
  if (v === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

export function parseFrontmatter(text: string): ParsedFile {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  if (!FENCE.test(lines[0] ?? "")) return { data: {}, body: text, hasFrontmatter: false };
  const end = lines.findIndex((l, i) => i > 0 && FENCE.test(l));
  if (end < 0) return { data: {}, body: text, hasFrontmatter: false };
  const data: Record<string, FrontValue> = {};
  for (const line of lines.slice(1, end)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const m = /^([A-Za-z][\w-]*)\s*:(.*)$/.exec(t);
    if (m) data[m[1]] = parseValue(m[2]);
  }
  return { data, body: lines.slice(end + 1).join("\n"), hasFrontmatter: true };
}

/** Set one key in the front-matter, keeping comments and every other line exactly as they are. */
export function setFrontmatterValue(text: string, key: string, value: FrontValue): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const out =
    value === undefined || value === "" ? `${key}:` : `${key}: ${typeof value === "string" && /[#:]\s|^\s|\s$/.test(value) ? JSON.stringify(value) : value}`;
  if (!FENCE.test(lines[0] ?? "")) return ["---", out, "---", ...lines].join(eol);
  const end = lines.findIndex((l, i) => i > 0 && FENCE.test(l));
  if (end < 0) return ["---", out, "---", ...lines].join(eol);
  const at = lines.findIndex((l, i) => i > 0 && i < end && new RegExp(`^\\s*${key}\\s*:`).test(l));
  if (at >= 0) lines[at] = out;
  else lines.splice(end, 0, out);
  return lines.join(eol);
}

import pc from "picocolors";
import pkg from "../../../package.json" with { type: "json" };
import { BRAND } from "../../brand.js";

export const VERSION: string = pkg.version;

const GRADIENT = [
  [99, 102, 241],
  [59, 130, 246],
  [6, 182, 212],
  [16, 185, 129],
];

function gradient(text: string): string {
  if (!pc.isColorSupported) return text;
  const chars = [...text];
  return chars
    .map((ch, i) => {
      const t = chars.length > 1 ? i / (chars.length - 1) : 0;
      const seg = Math.min(GRADIENT.length - 2, Math.floor(t * (GRADIENT.length - 1)));
      const lt = t * (GRADIENT.length - 1) - seg;
      const [a, b] = [GRADIENT[seg], GRADIENT[seg + 1]];
      const [r, g, bl] = a.map((v, k) => Math.round(v + (b[k] - v) * lt));
      return `\x1b[38;2;${r};${g};${bl}m${ch}\x1b[39m`;
    })
    .join("");
}

export function banner(): string {
  const title = ` ◆ ${BRAND.name.toUpperCase()} `;
  return ["", pc.bold(gradient(title)) + pc.dim(` v${VERSION}`), pc.dim(`  ${BRAND.tagline}`), pc.dim(`  by ${BRAND.author} · ${BRAND.repoUrl}`), ""].join(
    "\n",
  );
}

export const c = {
  ok: (s: string) => pc.green(s),
  warn: (s: string) => pc.yellow(s),
  err: (s: string) => pc.red(s),
  dim: (s: string) => pc.dim(s),
  bold: (s: string) => pc.bold(s),
  accent: (s: string) => pc.cyan(s),
  usd: (n: number | null | undefined) => (n == null ? pc.dim("n/a") : pc.bold(`$${n.toFixed(2)}`)),
};

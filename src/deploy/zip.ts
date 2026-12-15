import fs from "node:fs";
import path from "node:path";
import { zipSync } from "fflate";

export function zipDir(dir: string, outFile: string): { files: number; bytes: number } {
  const entries: Record<string, Uint8Array> = {};
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else entries[path.relative(dir, f).split(path.sep).join("/")] = fs.readFileSync(f);
    }
  };
  walk(dir);
  const data = zipSync(entries, { level: 6 });
  fs.writeFileSync(outFile, data);
  return { files: Object.keys(entries).length, bytes: data.length };
}

export function listFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else out.push(f);
    }
  };
  walk(dir);
  return out;
}

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { BRAND } from "../brand.js";

/** Provider id, e.g. "anthropic" | "openai" | "google" | "xai" | "local" | "mock" (plugins can add more). */
export type ProviderId = string;

const PriceSchema = z.object({ input: z.number().min(0), output: z.number().min(0) });

export const ProviderConfigSchema = z.object({
  model: z.string().optional(),
  apiKey: z.string().optional(),
  /** OpenAI-compatible base URL, e.g. Ollama http://localhost:11434/v1, LM Studio http://localhost:1234/v1 */
  baseURL: z.string().optional(),
  /** USD per million tokens, overrides the built-in price */
  price: PriceSchema.optional(),
});
export type ProviderConfig = z.infer<typeof ProviderConfigSchema>;

export const CONFIG_VERSION = 1;

export const ConfigSchema = z.object({
  version: z.number().int().default(CONFIG_VERSION),
  provider: z.string().default("anthropic"),
  providers: z.record(z.string(), ProviderConfigSchema).default({}),
  /** Max AI spend per site in USD (0 = no cap) */
  costCapUsd: z.number().min(0).default(5),
  /** Where converted websites and exports go (default: Documents/<product name>) */
  outputDir: z.string().optional(),
  /** Max AI fix rounds per page */
  maxFixRounds: z.number().int().min(0).max(5).default(2),
  /** Max pages to capture (posts beyond this are still imported from WordPress) */
  /** Pages captured with screenshots; 0 = all pages (up to 2000) */
  maxPages: z.number().int().min(0).max(2000).default(150),
  /** Click depth from the homepage; 0 = unlimited */
  maxDepth: z.number().int().min(0).max(50).default(0),
  /** Visual match target (%) below which AI fix rounds run */
  matchTarget: z.number().min(50).max(100).default(88),
  github: z.object({ token: z.string().optional(), owner: z.string().optional() }).optional(),
  vercel: z.object({ token: z.string().optional(), teamId: z.string().optional() }).optional(),
});
export type Config = z.infer<typeof ConfigSchema>;

export const DEFAULT_CONFIG: Config = ConfigSchema.parse({});

export function configDir(): string {
  const override = process.env[`${BRAND.envPrefix}_HOME`];
  if (override) return override;
  if (process.platform === "win32") return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), BRAND.configDirName);
  if (process.platform === "darwin") return path.join(os.homedir(), "Library", "Application Support", BRAND.configDirName);
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), BRAND.configDirName);
}

export const configPath = () => path.join(configDir(), "config.json");
export const hasConfig = () => fs.existsSync(configPath());

/** Upgrade older config files here when the format changes (bump CONFIG_VERSION). */
function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  return { ...raw, version: CONFIG_VERSION };
}

/** Load the user config. Invalid fields fall back to defaults instead of crashing. */
export function loadConfig(): Config {
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(fs.readFileSync(configPath(), "utf8"));
  } catch {
    /* first run */
  }
  const parsed = ConfigSchema.safeParse(migrate(raw));
  if (parsed.success) return parsed.data;
  // keep what is valid, drop the rest
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    const field = (ConfigSchema.shape as Record<string, z.ZodType>)[k];
    if (field?.safeParse(v).success) cleaned[k] = v;
  }
  return ConfigSchema.parse(cleaned);
}

/** Save with owner-only permissions (contains API keys). */
export function saveConfig(cfg: Config): void {
  fs.mkdirSync(configDir(), { recursive: true });
  const p = configPath();
  fs.writeFileSync(p, `${JSON.stringify({ ...cfg, version: CONFIG_VERSION }, null, 2)}\n`, { mode: 0o600 });
  try {
    fs.chmodSync(p, 0o600);
  } catch {
    /* not supported on Windows */
  }
}

export function maskKey(k?: string): string {
  if (!k) return "not set";
  return k.length <= 8 ? "••••" : `${k.slice(0, 4)}…${k.slice(-4)}`;
}

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BRAND } from "../brand.js";

export type ProviderId = "anthropic" | "openai" | "google" | "xai" | "local" | "mock";

export interface ProviderConfig {
  model?: string;
  apiKey?: string;
  /** For "local": OpenAI-compatible base URL (Ollama: http://localhost:11434/v1, LM Studio: http://localhost:1234/v1) */
  baseURL?: string;
  /** Optional price override in USD per million tokens */
  price?: { input: number; output: number };
}

export interface Config {
  provider: ProviderId;
  providers: Partial<Record<ProviderId, ProviderConfig>>;
  /** Max AI spend per site in USD (0 = no cap) */
  costCapUsd: number;
  /** Max fix rounds per layout in the compare loop */
  maxFixRounds: number;
  /** Max pages to capture */
  maxPages: number;
  github?: { token?: string; owner?: string };
  vercel?: { token?: string; teamId?: string };
}

export const DEFAULT_CONFIG: Config = {
  provider: "anthropic",
  providers: {},
  costCapUsd: 5,
  maxFixRounds: 2,
  maxPages: 60,
};

export function configDir(): string {
  if (process.env[`${BRAND.envPrefix}_HOME`]) return process.env[`${BRAND.envPrefix}_HOME`]!;
  if (process.platform === "win32") return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), BRAND.configDirName);
  if (process.platform === "darwin") return path.join(os.homedir(), "Library", "Application Support", BRAND.configDirName);
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), BRAND.configDirName);
}

export function configPath(): string {
  return path.join(configDir(), "config.json");
}

export function hasConfig(): boolean {
  return fs.existsSync(configPath());
}

export function loadConfig(): Config {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath(), "utf8"));
    return { ...DEFAULT_CONFIG, ...raw, providers: { ...(raw.providers || {}) } };
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

export function saveConfig(cfg: Config): void {
  fs.mkdirSync(configDir(), { recursive: true });
  const p = configPath();
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  try { fs.chmodSync(p, 0o600); } catch { /* windows */ }
}

const ENV_KEYS: Record<ProviderId, string[]> = {
  anthropic: ["ANTHROPIC_API_KEY"],
  openai: ["OPENAI_API_KEY"],
  google: ["GOOGLE_GENERATIVE_AI_API_KEY", "GEMINI_API_KEY"],
  xai: ["XAI_API_KEY"],
  local: [],
  mock: [],
};

/** Key from environment first, then config file. */
export function resolveApiKey(cfg: Config, id: ProviderId): string | undefined {
  for (const k of [`${BRAND.envPrefix}_${id.toUpperCase()}_KEY`, ...ENV_KEYS[id]]) {
    if (process.env[k]) return process.env[k];
  }
  return cfg.providers[id]?.apiKey;
}

export function maskKey(k?: string): string {
  if (!k) return "not set";
  return k.length <= 8 ? "••••" : `${k.slice(0, 4)}…${k.slice(-4)}`;
}

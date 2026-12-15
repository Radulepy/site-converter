import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { generateText, type ModelMessage } from "ai";
import type { z } from "zod";
import type { Config, ProviderId } from "../core/config.js";
import { type AgentRoute, createModel, modelFor, priceFor, routeFor } from "./registry.js";

export interface AIImage {
  /** JPEG or PNG bytes */
  data: Buffer;
  mediaType: "image/jpeg" | "image/png";
  width: number;
  height: number;
  label?: string;
}

export interface CostEntry {
  at: string;
  task: string;
  provider: ProviderId;
  model: string;
  inputTokens: number;
  outputTokens: number;
  usd: number | null;
  /** Agent that made the call (analyzer, page-designer…) */
  agent?: string;
  /** Answer reused from the cache: no cost */
  cached?: boolean;
}

/** One AI call may take a while (large screenshots, slow local models) but must never hang forever. */
const AI_TIMEOUT_MS = Number(process.env.SITE_CONVERTER_AI_TIMEOUT_MS || 300_000);

export class CostCapError extends Error {
  constructor(
    public spent: number,
    public cap: number,
    public next: number,
  ) {
    super(`AI cost cap reached: spent $${spent.toFixed(2)} of $${cap.toFixed(2)} (next step ~$${next.toFixed(2)}).`);
  }
}

/** Claude-style visual token estimate: 28x28 px patches, long edge capped. Used for all providers as an estimate. */
export function estimateImageTokens(w: number, h: number): number {
  const maxEdge = 2576;
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  const W = Math.round(w * scale),
    H = Math.round(h * scale);
  return Math.min(4784, Math.ceil(W / 28) * Math.ceil(H / 28));
}

export function estimateTextTokens(s: string): number {
  return Math.ceil(s.length / 3.6);
}

export interface AIClientOptions {
  /** Reuse identical earlier answers from .site-converter/ai-cache (default true; env SITE_CONVERTER_NO_CACHE=1 disables). */
  cache?: boolean;
}

/** The pieces of an agent the client needs (see src/agents). */
export interface AgentLike {
  id: string;
  system: string;
  provider?: string;
  model?: string;
  temperature?: number;
  maxOutputTokens?: number;
  maxImages?: number;
}

export class AIClient {
  /** Default provider/model (agents may route elsewhere). */
  readonly provider: ProviderId;
  readonly model: string;
  private ledgerPath: string;
  private cacheDir: string | null;
  entries: CostEntry[] = [];

  constructor(
    private cfg: Config,
    workDir: string,
    opts: AIClientOptions = {},
  ) {
    this.provider = cfg.provider;
    this.model = modelFor(cfg);
    this.ledgerPath = path.join(workDir, "cost.json");
    this.cacheDir = opts.cache === false || process.env.SITE_CONVERTER_NO_CACHE === "1" ? null : path.join(workDir, "ai-cache");
    try {
      this.entries = JSON.parse(fs.readFileSync(this.ledgerPath, "utf8"));
    } catch {
      this.entries = [];
    }
  }

  /** true when the provider has no model (rules engine only, e.g. "No AI"). */
  get isMock(): boolean {
    return createModel(this.cfg) === null;
  }

  /** Price of the default model. */
  get price() {
    return priceFor(this.cfg, this.provider, this.model);
  }

  /** Provider/model an agent's calls go to. */
  route(agent?: Pick<AgentLike, "id" | "provider" | "model">): AgentRoute {
    return routeFor(this.cfg, agent);
  }

  priceOf(route: Pick<AgentRoute, "provider" | "model">) {
    return priceFor(this.cfg, route.provider, route.model);
  }

  spentUsd(): number {
    return this.entries.reduce((s, e) => s + (e.usd ?? 0), 0);
  }

  /** USD for a number of tokens, with the default model or a given route. null = price unknown. */
  usdFor(inputTokens: number, outputTokens: number, route?: Pick<AgentRoute, "provider" | "model">): number | null {
    const p = route ? this.priceOf(route) : this.price;
    if (!p) return null;
    return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
  }

  /** Throws CostCapError when the estimated next call would exceed the cap. */
  checkBudget(estInput: number, estOutput: number, route?: Pick<AgentRoute, "provider" | "model">): void {
    const cap = this.cfg.costCapUsd;
    if (!cap) return;
    const next = this.usdFor(estInput, estOutput, route) ?? 0;
    const spent = this.spentUsd();
    if (spent + next > cap) throw new CostCapError(spent, cap, next);
  }

  private record(task: string, route: AgentRoute, inputTokens: number, outputTokens: number, extra: Partial<CostEntry> = {}) {
    const e: CostEntry = {
      at: new Date().toISOString(),
      task,
      provider: route.provider,
      model: route.model,
      inputTokens,
      outputTokens,
      usd: extra.cached ? 0 : this.usdFor(inputTokens, outputTokens, route),
      ...extra,
    };
    this.entries.push(e);
    fs.mkdirSync(path.dirname(this.ledgerPath), { recursive: true });
    fs.writeFileSync(this.ledgerPath, JSON.stringify(this.entries, null, 2));
  }

  private cacheFile(key: string): string | null {
    return this.cacheDir ? path.join(this.cacheDir, `${key}.txt`) : null;
  }

  /**
   * Ask the model for JSON matching `schema`. Retries once with the validation error.
   * Pass an `agent` (from agents/*.md) for its prompt, model routing and limits; or a raw `system` prompt.
   * Returns null in mock mode (callers fall back to rules).
   */
  async json<T>(opts: {
    task: string;
    schema: z.ZodType<T>;
    text: string;
    images?: AIImage[];
    agent?: AgentLike;
    system?: string;
    maxOutputTokens?: number;
    logDir?: string;
  }): Promise<T | null> {
    if (this.isMock) return null;
    const agent = opts.agent;
    const route = this.route(agent);
    const model = createModel(this.cfg, route.provider, route.model);
    if (!model) return null;
    const system = agent?.system ?? opts.system ?? "";
    const maxOut = opts.maxOutputTokens ?? agent?.maxOutputTokens ?? 8000;
    const temperature = agent?.temperature ?? 0.2;
    const images = (opts.images ?? []).slice(0, agent?.maxImages ?? 20);
    const estIn = estimateTextTokens(system + opts.text) + images.reduce((s, i) => s + estimateImageTokens(i.width, i.height), 0);

    // identical request answered before (re-run, resume after a crash or the cost cap): free
    const key = createHash("sha256")
      .update(JSON.stringify([route.provider, route.model, system, opts.text, temperature, maxOut]))
      .update(images.map((i) => createHash("sha256").update(i.data).digest("hex")).join(","))
      .digest("hex")
      .slice(0, 32);
    const cached = this.cacheFile(key);
    if (cached && fs.existsSync(cached)) {
      const v = opts.schema.safeParse(extractJson(fs.readFileSync(cached, "utf8")));
      if (v.success) {
        this.record(opts.task, route, 0, 0, { cached: true, agent: agent?.id });
        return v.data;
      }
    }

    this.checkBudget(estIn, Math.round(maxOut * 0.6), route);
    const content: any[] = [];
    for (const img of images) {
      if (img.label) content.push({ type: "text", text: img.label });
      content.push({ type: "file", data: img.data, mediaType: img.mediaType });
    }
    content.push({ type: "text", text: opts.text });
    const messages: ModelMessage[] = [{ role: "user", content }];

    let lastErr = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) {
        messages.push({ role: "user", content: [{ type: "text", text: `Your previous answer was invalid: ${lastErr}\nReturn ONLY corrected JSON.` }] });
      }
      const res = await generateText({
        model,
        system,
        messages,
        maxOutputTokens: maxOut,
        temperature,
        maxRetries: 2,
        abortSignal: AbortSignal.timeout(AI_TIMEOUT_MS),
      });
      this.record(opts.task, route, res.usage?.inputTokens ?? estIn, res.usage?.outputTokens ?? estimateTextTokens(res.text), { agent: agent?.id });
      if (opts.logDir) {
        fs.mkdirSync(opts.logDir, { recursive: true });
        fs.writeFileSync(path.join(opts.logDir, `${Date.now()}-${opts.task.replace(/[^a-z0-9]+/gi, "-")}.txt`), res.text);
      }
      const parsed = extractJson(res.text);
      if (parsed === undefined) {
        lastErr = "no JSON object found";
        messages.push({ role: "assistant", content: res.text });
        continue;
      }
      const v = opts.schema.safeParse(parsed);
      if (v.success) {
        if (cached) {
          fs.mkdirSync(path.dirname(cached), { recursive: true });
          fs.writeFileSync(cached, res.text);
        }
        return v.data;
      }
      lastErr = v.error.issues
        .slice(0, 8)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
      messages.push({ role: "assistant", content: res.text });
    }
    throw new Error(`AI returned invalid JSON for "${opts.task}": ${lastErr}`);
  }
}

export function extractJson(text: string): unknown {
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidates = [fence?.[1], text];
  for (const c of candidates) {
    if (!c) continue;
    const start = c.search(/[[{]/);
    if (start < 0) continue;
    const open = c[start],
      close = open === "{" ? "}" : "]";
    const end = c.lastIndexOf(close);
    if (end <= start) continue;
    try {
      return JSON.parse(c.slice(start, end + 1));
    } catch {
      /* try next */
    }
  }
  return undefined;
}

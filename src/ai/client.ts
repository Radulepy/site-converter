import fs from "node:fs";
import path from "node:path";
import { generateText, type ModelMessage } from "ai";
import type { z } from "zod";
import type { Config, ProviderId } from "../core/config.js";
import { createModel, modelFor, priceFor } from "./registry.js";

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
}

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

export class AIClient {
  readonly provider: ProviderId;
  readonly model: string;
  private ledgerPath: string;
  entries: CostEntry[] = [];

  constructor(
    private cfg: Config,
    workDir: string,
  ) {
    this.provider = cfg.provider;
    this.model = modelFor(cfg);
    this.ledgerPath = path.join(workDir, "cost.json");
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

  get price() {
    return priceFor(this.cfg, this.provider, this.model);
  }

  spentUsd(): number {
    return this.entries.reduce((s, e) => s + (e.usd ?? 0), 0);
  }

  usdFor(inputTokens: number, outputTokens: number): number | null {
    const p = this.price;
    if (!p) return null;
    return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
  }

  /** Throws CostCapError when the estimated next call would exceed the cap. */
  checkBudget(estInput: number, estOutput: number): void {
    const cap = this.cfg.costCapUsd;
    if (!cap) return;
    const next = this.usdFor(estInput, estOutput) ?? 0;
    const spent = this.spentUsd();
    if (spent + next > cap) throw new CostCapError(spent, cap, next);
  }

  private record(task: string, inputTokens: number, outputTokens: number) {
    const e: CostEntry = {
      at: new Date().toISOString(),
      task,
      provider: this.provider,
      model: this.model,
      inputTokens,
      outputTokens,
      usd: this.usdFor(inputTokens, outputTokens),
    };
    this.entries.push(e);
    fs.mkdirSync(path.dirname(this.ledgerPath), { recursive: true });
    fs.writeFileSync(this.ledgerPath, JSON.stringify(this.entries, null, 2));
  }

  /**
   * Ask the model for JSON matching `schema`. Retries once with the validation error.
   * Returns null in mock mode (callers fall back to rules).
   */
  async json<T>(opts: {
    task: string;
    system: string;
    text: string;
    images?: AIImage[];
    schema: z.ZodType<T>;
    maxOutputTokens?: number;
    logDir?: string;
  }): Promise<T | null> {
    if (this.isMock) return null;
    const model = createModel(this.cfg);
    if (!model) return null;
    const maxOut = opts.maxOutputTokens ?? 8000;
    const estIn = estimateTextTokens(opts.system + opts.text) + (opts.images ?? []).reduce((s, i) => s + estimateImageTokens(i.width, i.height), 0);
    this.checkBudget(estIn, Math.round(maxOut * 0.6));

    const content: any[] = [];
    for (const img of opts.images ?? []) {
      if (img.label) content.push({ type: "text", text: img.label });
      content.push({ type: "image", image: img.data, mediaType: img.mediaType });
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
        system: opts.system,
        messages,
        maxOutputTokens: maxOut,
        temperature: 0.2,
        maxRetries: 2,
      });
      this.record(opts.task, res.usage?.inputTokens ?? estIn, res.usage?.outputTokens ?? estimateTextTokens(res.text));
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
      if (v.success) return v.data;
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

import path from "node:path";
import * as p from "@clack/prompts";
import { generateText } from "ai";
import { createModel, listProviders, modelFor, priceFor, providerInfo, resolveApiKey } from "../../ai/registry.js";
import { browserPath, installChromiumInBackground } from "../../core/browser.js";
import { type Config, configPath, loadConfig, maskKey, type ProviderId, saveConfig } from "../../core/config.js";
import { defaultOutputRoot, exportsDir, outputRoot, websitesDir } from "../../core/workspace.js";
import { bail, spinner } from "../ui/prompt.js";
import { c } from "../ui/theme.js";

/** Send a tiny request to check the key and model. */
export async function testProvider(cfg: Config): Promise<{ ok: boolean; error?: string }> {
  try {
    const model = createModel(cfg);
    if (!model) return { ok: true };
    const r = await generateText({ model, prompt: "Reply with the single word OK.", maxOutputTokens: 16, maxRetries: 0 });
    return { ok: /ok/i.test(r.text) || r.text.length > 0 };
  } catch (e: any) {
    const msg = String(e?.message || e);
    return { ok: false, error: msg.length > 300 ? msg.slice(0, 300) + "…" : msg };
  }
}

export async function setupCommand(opts: { quick?: boolean } = {}): Promise<Config> {
  const cfg = loadConfig();
  p.note("Pick the AI that will rebuild your websites.\nYou pay the AI provider directly; the tool itself is free.", "AI provider");

  const provider = bail(
    await p.select({
      message: "Which AI should we use?",
      initialValue: cfg.provider,
      options: listProviders().map((pr) => ({
        value: pr.id,
        label: pr.label,
        hint: pr.hint,
      })),
    }),
  ) as ProviderId;
  cfg.provider = provider;
  const info = providerInfo(provider);
  if (info.note) p.log.info(c.dim(info.note));
  cfg.providers[provider] ||= {};
  const pc_ = cfg.providers[provider];

  if (info.defaultBaseURL) {
    pc_.baseURL = bail(
      await p.text({
        message: "Local server URL (OpenAI-compatible)",
        placeholder: info.defaultBaseURL,
        initialValue: pc_.baseURL || info.defaultBaseURL,
        validate: (v) => (/^https?:\/\//.test(v || "") ? undefined : "Enter a URL like http://localhost:11434/v1"),
      }),
    );
  }

  if (!info.free) {
    p.note(
      `While converting, screenshots and the text of the website are sent to ${info.label} to design the pages.\n` +
        "Only convert sites you own or have permission for (e.g. a client's site with their consent).\n" +
        "For maximum privacy, choose a local model: nothing leaves your computer.",
      "Privacy",
    );
  }

  if (info.needsKey) {
    const existing = resolveApiKey(cfg, provider);
    let change = true;
    if (existing) {
      change = bail(await p.confirm({ message: `API key found (${maskKey(existing)}). Replace it?`, initialValue: false }));
    } else if (info.keyUrl) {
      p.log.info(`Get a key here: ${c.accent(info.keyUrl)}`);
    }
    if (change) {
      pc_.apiKey = bail(
        await p.password({
          message: `${info.label} API key`,
          mask: "•",
          validate: (v) => ((v || "").trim().length > 10 ? undefined : "That key looks too short"),
        }),
      ).trim();
    }
  }

  const modelChoice =
    info.suggestedModels.length === 1 && !info.needsKey && info.create({ model: info.defaultModel }) === null
      ? info.defaultModel
      : bail(
          await p.select({
            message: "Model",
            initialValue: modelFor(cfg, provider),
            options: [
              ...info.suggestedModels.map((m, i) => ({ value: m, label: m, hint: i === 0 ? "default" : undefined })),
              { value: "__custom", label: "Other model…" },
            ],
          }),
        );
  pc_.model =
    modelChoice === "__custom"
      ? bail(await p.text({ message: "Model id", placeholder: info.defaultModel, validate: (v) => (v ? undefined : "Required") })).trim()
      : String(modelChoice);

  if (!info.free && !priceFor(cfg, provider, pc_.model!)) {
    const setPrice = bail(await p.confirm({ message: "We don't know this model's price yet. Enter it so we can show costs?", initialValue: false }));
    if (setPrice) {
      const inp = Number(bail(await p.text({ message: "Input price, USD per million tokens", placeholder: "2" })));
      const out = Number(bail(await p.text({ message: "Output price, USD per million tokens", placeholder: "10" })));
      if (inp >= 0 && out >= 0) pc_.price = { input: inp, output: out };
    }
  }

  if (!opts.quick) {
    const cap = bail(
      await p.text({
        message: "Maximum AI spend per website (USD, 0 = no limit)",
        initialValue: String(cfg.costCapUsd),
        validate: (v) => (Number(v) >= 0 ? undefined : "Enter a number"),
      }),
    );
    cfg.costCapUsd = Number(cap);
    const folder = bail(
      await p.text({
        message: "Folder for your converted websites and exports",
        initialValue: outputRoot(cfg),
        validate: (v) => (v?.trim() ? undefined : "Enter a folder"),
      }),
    );
    cfg.outputDir = path.resolve(folder.trim()) === defaultOutputRoot() ? undefined : path.resolve(folder.trim());
    p.log.info(`Websites: ${websitesDir(cfg)}\nExports:  ${exportsDir(cfg)}`);
  }

  if (info.needsKey || info.defaultBaseURL) {
    const s = spinner();
    s.start("Testing the connection…");
    const t = await testProvider(cfg);
    if (t.ok) s.stop(c.ok("Connection works ✓"));
    else {
      s.error(c.err("Could not reach the AI"));
      p.log.warn(t.error || "Unknown error");
      const keep = bail(await p.confirm({ message: "Save these settings anyway?", initialValue: false }));
      if (!keep) {
        p.cancel("Not saved. Run setup again.");
        process.exit(1);
      }
    }
  }

  saveConfig(cfg);
  p.log.success(`Saved to ${c.dim(configPath())}`);

  if (!browserPath()) {
    const s = spinner();
    s.start("No Chrome or Edge found. Downloading a browser for screenshots (one time)…");
    const ok = await installChromiumInBackground((l) => s.message(`Downloading browser… ${l.slice(0, 60)}`));
    if (ok) s.stop(c.ok("Browser ready ✓"));
    else s.error("Browser download failed. Install Google Chrome and try again.");
  }
  return cfg;
}

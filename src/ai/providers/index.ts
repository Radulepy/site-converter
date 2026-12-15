import type { ProviderDefinition } from "../types.js";
import { anthropic } from "./anthropic.js";
import { google } from "./google.js";
import { local } from "./local.js";
import { mock } from "./mock.js";
import { openai } from "./openai.js";
import { xai } from "./xai.js";

/** Built-in providers, in menu order. */
export const BUILTIN_PROVIDERS: ProviderDefinition[] = [anthropic, openai, google, xai, local, mock];

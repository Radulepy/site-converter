/**
 * Site Converter: programmatic API.
 *
 * @example
 * import { convertSite } from "site-converter";
 * const { project, generate } = await convertSite({
 *   url: "https://example.com",
 *   outDir: "./example-site",
 *   onEvent: (e) => e.type === "status" && console.log(e.message),
 * });
 *
 * Extension points (call before convertSite):
 *   agents/<id>.md          AI agent prompts + model settings (loadAgent / customizeAgent / setAgentSetting)
 *   registerProvider()      new AI provider          (src/ai/types.ts → ProviderDefinition)
 *   registerSource()        new platform adapter     (src/sources/types.ts → SourceAdapter)
 *   registerSection()       new section type         (src/sections/define.ts → defineSection) + template component
 *   registerDeployTarget()  new hosting target       (src/deploy/types.ts → DeployTarget)
 */

// AI agents (agents/*.md)
export {
  AGENT_IDS,
  type Agent,
  type AgentId,
  type AgentSet,
  agentDirs,
  customizeAgent,
  listAgents,
  loadAgent,
  loadAgents,
  resetAgent,
  setAgentSetting,
} from "./agents/index.js";
export { AIClient, type AIClientOptions, CostCapError } from "./ai/client.js";
// extension points
export { type AgentRoute, createModel, listProviders, providerInfo, registerProvider, routeFor } from "./ai/registry.js";
export type { Price, ProviderDefinition } from "./ai/types.js";
export { BRAND } from "./brand.js";
export { type CaptureOptions, captureSite } from "./capture/index.js";
export { detectLanguage, resolveLanguage } from "./capture/lang.js";
export type { Block, CapturedPage, CapturedSite, DesignTokens } from "./capture/types.js";
export { detectTrackers, type PageWeight, type Tracker } from "./capture/weight.js";
export { type Config, ConfigSchema, configPath, loadConfig, saveConfig } from "./core/config.js";
// engine
export { type ConversionEvent, type ConvertSiteOptions, type ConvertSiteResult, type CostEstimate, convertSite, loadSavedCapture } from "./core/convert.js";
export { type ErrorCode, isSiteConverterError, SiteConverterError } from "./core/errors.js";
export { createProjectFromTemplate, Project, type ProjectState, templateDir } from "./core/project.js";
export { type Prompter, scriptedPrompter } from "./core/prompter.js";
export {
  type DeployContext,
  type DeployResult,
  type DeployTarget,
  deployWarnings,
  getDeployTarget,
  listDeployTargets,
  registerDeployTarget,
} from "./deploy/index.js";
export { applyEdit, listVersions, saveVersion, undoLast } from "./edit/edit.js";
export { type AuditResult, auditSite } from "./generate/audit.js";
export { buildSite, type PreviewServer, startPreview } from "./generate/build.js";
export { type OptimizeResult, optimizeImages } from "./generate/optimize.js";
export { type CostPart, estimateCost, type GenerateResult, generateSite, type PageResult } from "./generate/pipeline.js";
export { contrastRatio, ensureContrast } from "./generate/theme.js";
export { allSections, BUILTIN_SECTIONS, defineSection, registerSection, type SectionDefinition, type SectionSpec, sectionCatalog } from "./sections/index.js";
export { listSources, registerSource, type SourceAdapter, type SourceItem, type SourceResult } from "./sources/index.js";

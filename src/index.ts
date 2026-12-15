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
 *   registerProvider()      new AI provider          (src/ai/types.ts → ProviderDefinition)
 *   registerSource()        new platform adapter     (src/sources/types.ts → SourceAdapter)
 *   registerSection()       new section type         (src/sections/define.ts → defineSection) + template component
 *   registerDeployTarget()  new hosting target       (src/deploy/types.ts → DeployTarget)
 */

export { AIClient, CostCapError } from "./ai/client.js";
// extension points
export { createModel, listProviders, providerInfo, registerProvider } from "./ai/registry.js";
export type { Price, ProviderDefinition } from "./ai/types.js";
export { BRAND } from "./brand.js";
export { type CaptureOptions, captureSite } from "./capture/index.js";
export type { Block, CapturedPage, CapturedSite, DesignTokens } from "./capture/types.js";
export { type Config, ConfigSchema, configPath, loadConfig, saveConfig } from "./core/config.js";
// engine
export { type ConversionEvent, type ConvertSiteOptions, type ConvertSiteResult, type CostEstimate, convertSite } from "./core/convert.js";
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
export { buildSite, type PreviewServer, startPreview } from "./generate/build.js";
export { estimateCost, type GenerateResult, generateSite, type PageResult } from "./generate/pipeline.js";
export { allSections, BUILTIN_SECTIONS, defineSection, registerSection, type SectionDefinition, type SectionSpec, sectionCatalog } from "./sections/index.js";
export { listSources, registerSource, type SourceAdapter, type SourceItem, type SourceResult } from "./sources/index.js";

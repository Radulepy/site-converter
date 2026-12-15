import { loadAgent } from "../agents/index.js";

/**
 * The system prompts now live in agents/*.md (one file per agent, editable and overridable).
 * These helpers are kept for library users and return the prompt of the agent currently in effect.
 * @deprecated Use loadAgent("page-designer").system etc.
 */
export const systemAnalyze = (projectDir?: string) => loadAgent("analyzer", { projectDir }).system;
/** @deprecated Use loadAgent("page-designer").system */
export const systemPage = (projectDir?: string) => loadAgent("page-designer", { projectDir }).system;
/** @deprecated Use loadAgent("page-fixer").system */
export const systemFix = (projectDir?: string) => loadAgent("page-fixer", { projectDir }).system;
/** @deprecated Use loadAgent("site-editor").system */
export const systemEdit = (projectDir?: string) => loadAgent("site-editor", { projectDir }).system;

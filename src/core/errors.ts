/** Error codes the UI can map to friendly messages (and docs pages later). */
export type ErrorCode =
  | "NO_BROWSER"
  | "NODE_RUNTIME"
  | "CAPTURE_FAILED"
  | "NPM_INSTALL_FAILED"
  | "BUILD_FAILED"
  | "COST_CAP"
  | "AI_INVALID_RESPONSE"
  | "NO_AI_PROVIDER"
  | "DEPLOY_FAILED";

/** An expected error with a machine-readable code and a human hint (what to do next). */
export class SiteConverterError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly hint?: string,
  ) {
    super(message);
    this.name = "SiteConverterError";
  }
}

export function isSiteConverterError(e: unknown): e is SiteConverterError {
  return e instanceof SiteConverterError;
}

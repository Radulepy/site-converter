import type { DeployTarget } from "../types.js";
import { githubTarget } from "./github.js";
import { vercelTarget } from "./vercel.js";
import { zipTarget } from "./zip.js";

export const BUILTIN_DEPLOY_TARGETS: DeployTarget[] = [githubTarget, vercelTarget, zipTarget];

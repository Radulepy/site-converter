import { defineConfig } from "tsup";

export default defineConfig([
  // CLI executable: bootstrap.ts checks the Node version, then loads the rest (index.ts) as a separate chunk
  {
    entry: { cli: "src/cli/bootstrap.ts" },
    splitting: true,
    format: ["esm"],
    target: "node20",
    platform: "node",
    clean: true,
    sourcemap: true,
    banner: { js: "#!/usr/bin/env node" },
  },
  // Library (programmatic API + type declarations)
  {
    entry: { index: "src/index.ts" },
    format: ["esm"],
    target: "node20",
    platform: "node",
    sourcemap: true,
  },
]);

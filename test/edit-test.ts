import { AIClient } from "../src/ai/client.js";
import { loadConfig } from "../src/core/config.js";
import { Project } from "../src/core/project.js";
import { applyEdit, listVersions, undoLast } from "../src/edit/edit.js";

const project = new Project(process.argv[2]);
const cfg = loadConfig();
const ai = new AIClient(cfg, project.work);
console.log("before:", project.site().theme.colors.primary);
const r = await applyEdit({ project, cfg, ai, instruction: "make the main colour purple" });
console.log("edit:", r.summary, r.changed, "→", project.site().theme.colors.primary);
console.log(
  "versions:",
  (await listVersions(project)).map((v) => v.message),
);
console.log("undo:", await undoLast(project), "→", project.site().theme.colors.primary);

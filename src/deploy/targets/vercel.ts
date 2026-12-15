import { saveVersion } from "../../edit/edit.js";
import { buildSite } from "../../generate/build.js";
import type { DeployTarget } from "../types.js";
import { slugify } from "../util.js";
import { deployVercel } from "../vercel-api.js";

export const vercelTarget: DeployTarget = {
  id: "vercel",
  label: "Vercel",
  hint: "free hosting, fast global CDN",
  async deploy({ project, cfg, ui, saveConfig }) {
    let token = process.env.VERCEL_TOKEN || cfg.vercel?.token;
    if (!token) {
      ui.info("Create a token at https://vercel.com/account/tokens");
      token = (await ui.password({ message: "Vercel token" })).trim();
      if (await ui.confirm({ message: "Remember this token on this computer?", initialValue: true })) saveConfig({ ...cfg, vercel: { ...cfg.vercel, token } });
    }
    const site = project.site<{ name: string; url?: string }>();
    const name = await ui.text({
      message: "Project name (becomes name.vercel.app)",
      initialValue: slugify(site.name),
      validate: (v) => (/^[a-z0-9-]{1,52}$/.test(v) ? undefined : "lowercase letters, numbers and -"),
    });
    const url = `https://${name}.vercel.app`;
    const source = project.stateOrEmpty().sourceUrl;
    if (!site.url || /example\.com|127\.0\.0\.1|localhost/.test(site.url) || (source && site.url === new URL(source).origin)) {
      project.writeJson(project.siteJsonPath, { ...site, url });
    }
    const b = await ui.task("Building…", () => buildSite(project));
    if (!b.ok) throw new Error(`Build failed:\n${b.output.slice(-1500)}`);
    const r = await ui.task("Uploading to Vercel…", (status) => deployVercel({ project, token: token!, name, teamId: cfg.vercel?.teamId, onStatus: status }));
    await saveVersion(project, "Deploy to Vercel");
    project.saveState({ step: "deployed", deploy: { ...project.stateOrEmpty().deploy, vercel: { project: name, url: r.siteUrl } } });
    return {
      url: r.siteUrl,
      links: [{ label: "This deployment", url: r.deploymentUrl }],
      message: "Custom domain: add it in the Vercel dashboard → Project → Domains.",
    };
  },
};

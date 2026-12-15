import { maskKey } from "../../core/config.js";
import { deployGithub, ghCliToken } from "../github-api.js";
import type { DeployTarget } from "../types.js";
import { slugify } from "../util.js";

export const githubTarget: DeployTarget = {
  id: "github",
  label: "GitHub Pages",
  hint: "free hosting + a repo with the source code",
  async deploy({ project, cfg, ui, saveConfig }) {
    let token = process.env.GITHUB_TOKEN || cfg.github?.token || (await ghCliToken());
    if (!token) {
      ui.info("Create a token at https://github.com/settings/tokens/new?scopes=repo,workflow&description=site-converter (scopes: repo, workflow).");
      token = (await ui.password({ message: "GitHub token" })).trim();
      if (await ui.confirm({ message: "Remember this token on this computer?", initialValue: true })) saveConfig({ ...cfg, github: { ...cfg.github, token } });
    } else ui.info(`Using GitHub token ${maskKey(token)}`);
    const repo = await ui.text({
      message: "Repository name",
      initialValue: slugify(project.site<{ name: string }>().name),
      validate: (v) => (/^[A-Za-z0-9._-]+$/.test(v) ? undefined : "Letters, numbers, - _ . only"),
    });
    const domain = (await ui.text({ message: "Custom domain (optional, e.g. www.example.com)", placeholder: "leave empty to use username.github.io" })).trim();
    const isPrivate = await ui.confirm({ message: "Make the repository private? (GitHub Pages on private repos needs a paid plan)", initialValue: false });
    const r = await ui.task("Publishing to GitHub…", (status) =>
      deployGithub({ project, token: token!, repo, isPrivate, customDomain: domain || undefined, onStatus: status }),
    );
    project.saveState({ step: "deployed", deploy: { ...project.stateOrEmpty().deploy, github: { repo: r.repoUrl, url: r.siteUrl } } });
    return {
      url: r.siteUrl,
      links: [
        { label: "Repository", url: r.repoUrl },
        { label: "Build log", url: r.actionsUrl },
      ],
      message: `Live in 1–2 minutes.${domain ? ` DNS: point ${domain} to GitHub Pages (CNAME → <user>.github.io).` : ""}`,
    };
  },
};

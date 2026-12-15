import fs from "node:fs";
import path from "node:path";
import { git, gitTokenEnv, run } from "../core/exec.js";
import type { Project } from "../core/project.js";

const API = "https://api.github.com";

async function gh(token: string, method: string, url: string, body?: unknown) {
  const r = await fetch(API + url, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "site-converter" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let data: any;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = text;
  }
  return { status: r.status, data };
}

/** Token from the GitHub CLI if it is installed and logged in. */
export async function ghCliToken(): Promise<string | undefined> {
  const r = await run("gh", ["auth", "token"]);
  return r.code === 0 ? r.output.trim().split("\n").pop() : undefined;
}

export async function githubUser(token: string): Promise<string> {
  const r = await gh(token, "GET", "/user");
  if (r.status !== 200)
    throw new Error(`GitHub token rejected (HTTP ${r.status}). Create a token at https://github.com/settings/tokens with the "repo" and "workflow" scopes.`);
  return r.data.login;
}

export const PAGES_WORKFLOW = `name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci || npm install
      - run: npm run build
        env:
          BASE_PATH: \${{ vars.BASE_PATH }}
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
`;

/**
 * Create (or reuse) a repo, push the project and turn on GitHub Pages (built by GitHub Actions).
 * Returns the expected site URL.
 */
export async function deployGithub(opts: {
  project: Project;
  token: string;
  repo: string;
  isPrivate: boolean;
  customDomain?: string;
  onStatus?: (m: string) => void;
}) {
  const { project, token } = opts;
  const log = opts.onStatus || (() => {});
  const owner = await githubUser(token);
  log(`Signed in as ${owner}`);
  let r = await gh(token, "GET", `/repos/${owner}/${opts.repo}`);
  if (r.status === 404) {
    log("Creating repository…");
    r = await gh(token, "POST", "/user/repos", {
      name: opts.repo,
      private: opts.isPrivate,
      description: "Website generated with Site Converter",
      has_issues: false,
      has_wiki: false,
    });
    if (r.status >= 300) throw new Error(`Could not create the repository: ${r.data?.message || r.status}`);
  }
  const userSite = opts.repo.toLowerCase() === `${owner.toLowerCase()}.github.io`;
  const basePath = opts.customDomain || userSite ? "" : `/${opts.repo}`;
  const siteUrl = opts.customDomain ? `https://${opts.customDomain}` : `https://${owner.toLowerCase()}.github.io${basePath}`;

  const wf = path.join(project.dir, ".github", "workflows", "deploy.yml");
  fs.mkdirSync(path.dirname(wf), { recursive: true });
  fs.writeFileSync(wf, PAGES_WORKFLOW);
  const siteJson = project.site<any>();
  siteJson.url = opts.customDomain ? `https://${opts.customDomain}` : `https://${owner.toLowerCase()}.github.io`;
  delete siteJson.basePath; // the sub-folder is passed to the build as BASE_PATH (repo variable), so local previews keep working
  project.writeJson(project.siteJsonPath, siteJson);
  if (opts.customDomain) fs.writeFileSync(path.join(project.publicDir, "CNAME"), opts.customDomain + "\n");

  log("Pushing files…");
  if (!fs.existsSync(path.join(project.dir, ".git"))) await git(["init", "-q", "-b", "main"], project.dir);
  await git(["add", "-A"], project.dir);
  await git(["commit", "-q", "-m", "Deploy to GitHub Pages", "--allow-empty"], project.dir);
  const remote = `https://github.com/${owner}/${opts.repo}.git`;
  const push = await git(["push", "-q", "--force", remote, "HEAD:main"], project.dir, gitTokenEnv(token));
  if (push.code !== 0) throw new Error(`git push failed: ${push.output.split(token).join("***").slice(-400)}`);

  // repo variable used by the workflow
  const v = await gh(token, "POST", `/repos/${owner}/${opts.repo}/actions/variables`, { name: "BASE_PATH", value: basePath });
  if (v.status === 409) await gh(token, "PATCH", `/repos/${owner}/${opts.repo}/actions/variables/BASE_PATH`, { name: "BASE_PATH", value: basePath });

  log("Turning on GitHub Pages…");
  const pages = await gh(token, "POST", `/repos/${owner}/${opts.repo}/pages`, { build_type: "workflow" });
  if (pages.status >= 300 && pages.status !== 409) {
    const why = pages.status === 422 && opts.isPrivate ? " (GitHub Pages for private repos needs a paid GitHub plan; make the repo public or use Vercel)" : "";
    throw new Error(`Could not enable GitHub Pages: ${pages.data?.message || pages.status}${why}`);
  }
  if (opts.customDomain) await gh(token, "PUT", `/repos/${owner}/${opts.repo}/pages`, { cname: opts.customDomain, build_type: "workflow" });
  // re-run the workflow now that Pages exists
  await gh(token, "POST", `/repos/${owner}/${opts.repo}/actions/workflows/deploy.yml/dispatches`, { ref: "main" });
  return { repoUrl: `https://github.com/${owner}/${opts.repo}`, siteUrl: siteUrl + "/", actionsUrl: `https://github.com/${owner}/${opts.repo}/actions` };
}

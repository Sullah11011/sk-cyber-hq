// Engineering agents save their code to the company GitHub repo, each task on its
// own branch. Nothing here touches the default branch or goes live: merging and
// deploying stay behind the owner's approval.

export type CodeFile = { path: string; content: string };

const api = () => (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "");

export function githubReady() {
  return Boolean(process.env.GITHUB_TOKEN && process.env.GITHUB_REPO);
}

async function gh(path: string, init: { method?: string; body?: unknown } = {}) {
  const res = await fetch(`${api()}/repos/${process.env.GITHUB_REPO}${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "content-type": "application/json",
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data: data as Record<string, any> };
}

function safePath(p: string) {
  const clean = p.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean || clean.split("/").some((seg) => seg === ".." || seg === "") || clean.startsWith(".github/")) return null;
  return clean;
}

/** Commit files to branch `agents/<branch>`. Returns the branch URL, or an error message. */
export async function commitFiles(branch: string, files: CodeFile[], message: string) {
  if (!githubReady()) return { ok: false as const, error: "GitHub is not connected (GITHUB_TOKEN / GITHUB_REPO)" };
  const name = `agents/${branch.toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 60)}`;

  const repo = await gh("");
  if (!repo.ok) return { ok: false as const, error: `GitHub repo not reachable (${repo.status})` };
  const base = repo.data.default_branch as string;

  const existing = await gh(`/git/ref/heads/${name}`);
  if (!existing.ok) {
    const head = await gh(`/git/ref/heads/${base}`);
    if (!head.ok) return { ok: false as const, error: `Can't read ${base} (${head.status})` };
    const made = await gh("/git/refs", { method: "POST", body: { ref: `refs/heads/${name}`, sha: head.data.object.sha } });
    if (!made.ok) return { ok: false as const, error: `Can't create branch (${made.status})` };
  }

  let written = 0;
  for (const f of files.slice(0, 20)) {
    const path = safePath(f.path);
    if (!path || f.content.length > 500_000) continue;
    const current = await gh(`/contents/${encodeURI(path)}?ref=${encodeURIComponent(name)}`);
    const put = await gh(`/contents/${encodeURI(path)}`, {
      method: "PUT",
      body: {
        message: `${message} (${path})`,
        content: Buffer.from(f.content, "utf8").toString("base64"),
        branch: name,
        ...(current.ok && current.data.sha ? { sha: current.data.sha } : {}),
      },
    });
    if (put.ok) written++;
  }
  return { ok: true as const, branch: name, written, url: `https://github.com/${process.env.GITHUB_REPO}/tree/${name}` };
}

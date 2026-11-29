/**
 * Work out which site a workspace belongs to.
 *
 * A user asking "how does my site score" has not given a URL, and an audit tool
 * that demands one pushes the agent into inventing a target — which is how a
 * third-party site ends up being crawled by accident. So the tools accept an
 * omitted URL and resolve it here, from files the workspace already has.
 *
 * Resolution is ordered and each source is a fact about the project, never a
 * guess:
 *  1. `.dsh-geo/site.json` or `.dsh-geo/site` — an explicit answer the user put
 *     in the workspace, so it always wins.
 *  2. `package.json` — `homepage`, then `repository.url` when it names a host
 *     that is not a code host.
 *  3. `CNAME` — a GitHub Pages custom domain.
 *
 * When nothing resolves, the caller must ask the user rather than pick a site.
 * There is deliberately no fallback to any site.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

/** Hosts that serve source code, not the published site. */
const CODE_HOSTS = new Set([
  'github.com', 'gitlab.com', 'bitbucket.org', 'codeberg.org', 'gitee.com',
  'ssh.dev.azure.com', 'dev.azure.com',
]);

function normalize(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Whether a URL points at source code rather than a published site. */
function isCodeHost(value) {
  try {
    return CODE_HOSTS.has(new URL(value).hostname.replace(/^www\./, ''));
  } catch {
    return false;
  }
}

/**
 * `https://github.com/<owner>/<repo>` → `https://<owner>.github.io/<repo>/`.
 *
 * Only for github.com; a project hosted elsewhere has no Pages convention to
 * infer from, and guessing its deployment URL would be inventing one.
 */
function pagesUrlFromRepository(repository) {
  const raw = typeof repository === 'string' ? repository : repository?.url;
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/^git\+/, '').replace(/\.git$/, '');
  let parsed;
  try {
    parsed = new URL(cleaned);
  } catch {
    return null;
  }
  if (parsed.hostname.replace(/^www\./, '') !== 'github.com') return null;
  const [owner, repo] = parsed.pathname.split('/').filter(Boolean);
  if (!owner || !repo) return null;
  return {
    url: `https://${owner}.github.io/${repo}/`,
    source: 'package.json repository (GitHub Pages convention)',
  };
}

async function readFileOrNull(file) {
  try {
    return await fs.readFile(file, 'utf8');
  } catch {
    return null;
  }
}

/**
 * @param {string} cwd - Workspace root.
 * @returns {Promise<{url: string, source: string}|null>} Resolved site, or null.
 */
export async function inferSiteUrl(cwd) {
  // 1. Explicit configuration wins.
  const declared = await readFileOrNull(path.join(cwd, '.dsh-geo', 'site.json'));
  if (declared) {
    try {
      const parsed = JSON.parse(declared);
      const url = normalize(parsed?.url ?? parsed);
      if (url) return { url, source: '.dsh-geo/site.json' };
    } catch {
      // A malformed file is reported as no answer rather than crashing a scan.
    }
  }
  const plain = await readFileOrNull(path.join(cwd, '.dsh-geo', 'site'));
  if (plain) {
    const url = normalize(plain.split('\n')[0]);
    if (url) return { url, source: '.dsh-geo/site' };
  }

  // 2. package.json: homepage first, then a repository URL. A URL on a code
  // host is the source repository, not the published site, so it is skipped —
  // scanning github.com/<owner>/<repo> would audit a repository page.
  const manifest = await readFileOrNull(path.join(cwd, 'package.json'));
  if (manifest) {
    try {
      const parsed = JSON.parse(manifest);
      const homepage = normalize(parsed.homepage);
      if (homepage && !isCodeHost(homepage)) {
        return { url: homepage, source: 'package.json homepage' };
      }

      const repo = parsed.repository;
      const repoUrl = normalize(typeof repo === 'string' ? repo : repo?.url);
      if (repoUrl && !isCodeHost(repoUrl)) {
        return { url: repoUrl, source: 'package.json repository' };
      }

      // A GitHub repository commonly publishes to `<owner>.github.io/<repo>`.
      // Derive it only from an explicit github.com repository URL, so it never
      // fires on a project that merely has a dependency on GitHub.
      const pages = pagesUrlFromRepository(repo);
      if (pages) return pages;
    } catch {
      // Same as above: unreadable metadata is not an error, just no answer.
    }
  }

  // 3. GitHub Pages custom domain.
  const cname = await readFileOrNull(path.join(cwd, 'CNAME'));
  if (cname) {
    const host = cname.split('\n')[0].trim();
    if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) {
      return { url: `https://${host}/`, source: 'CNAME' };
    }
  }

  return null;
}

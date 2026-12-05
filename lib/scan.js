/**
 * Deterministic site scanner.
 *
 * Produces the artifact the rubric scores: robots decisions, sitemap contents,
 * llms.txt, and a bounded set of raw-HTML page fact sheets. No rendering, no
 * LLM calls, no wall-clock values inside page facts, so the same site (with the
 * same `now`) always yields the same artifact.
 *
 * Safety: destination validation, per-hop redirect checks, body caps, timeouts
 * and per-host rate limits all come from lib/fetch.js; this module also honours
 * robots.txt for every request it makes.
 */

import { analyzeHtml } from './html.js';
import { createTransport, DEFAULT_USER_AGENT, FetchError } from './fetch.js';
import {
  aiCrawlerPolicy, baiduspiderAccess, bingbotAccess, blocksEverything, crawlerAccess,
  crawlDelayMs, googlebotAccess, isAllowed, parseRobots,
} from './robots.js';

export const SCAN_VERSION = 'scan@1';

export const SCAN_DEFAULTS = {
  respectRobots: true,
  allowPrivate: false,
  insecureTls: false,
  maxPages: 6,
  maxBytes: 1_500_000,
  robotsMaxBytes: 256_000,
  sitemapMaxBytes: 512_000,
  llmsMaxBytes: 64_000,
  probeCrawlers: true,
  timeoutMs: 10_000,
  rateLimitMs: 250,
  maxRedirects: 5,
  userAgent: DEFAULT_USER_AGENT,
  now: null,
  signal: null,
};

const SITEMAP_URL_LIMIT = 2000;
const LLMS_TEXT_LIMIT = 4000;
const ROBOTS_TEXT_LIMIT = 16_000;
const PAGE_TEXT_LIMIT = 20_000;
const HTML_ASSET = /\.(?:png|jpe?g|gif|svg|webp|avif|ico|css|js|mjs|json|xml|txt|pdf|zip|gz|tgz|tar|mp4|webm|mov|mp3|wav|ogg|woff2?|ttf|eot|wasm|map)$/i;

const ROBOTS_HEADER_KEYS = [
  'content-type',
  'x-robots-tag',
  'strict-transport-security',
  'content-security-policy',
  'x-content-type-options',
  'referrer-policy',
  'permissions-policy',
  'link',
  'last-modified',
  'cache-control',
  'vary',
];

function pickHeaders(headers) {
  const picked = {};
  for (const key of ROBOTS_HEADER_KEYS) {
    if (headers[key] !== undefined) picked[key] = String(headers[key]).slice(0, 1000);
  }
  return picked;
}

function canonicalize(rawUrl) {
  try {
    const url = new URL(rawUrl);
    url.hash = '';
    if (url.pathname.endsWith('/index.html')) url.pathname = url.pathname.slice(0, -'index.html'.length);
    return url.href;
  } catch {
    return null;
  }
}

function looksLikeHtml(contentType, body) {
  if (/html|xhtml/i.test(contentType ?? '')) return true;
  if (contentType) return false;
  return /^\s*<(!doctype\s+html|html[\s>])/i.test(String(body ?? '').slice(0, 500));
}

function parseLocUrls(xml) {
  const urls = [];
  const pattern = /<loc>\s*([^<]+?)\s*<\/loc>/gi;
  let match = pattern.exec(xml);
  while (match && urls.length < SITEMAP_URL_LIMIT) {
    const value = match[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    if (/^https?:\/\//i.test(value)) urls.push(value);
    match = pattern.exec(xml);
  }
  return urls;
}

function parseLlms(text) {
  const body = String(text ?? '');
  const lines = body.split(/\r?\n/);
  const firstLine = lines.find((line) => line.trim().length > 0) ?? '';
  const sections = lines.filter((line) => /^##\s+\S/.test(line));
  const links = body.match(/\[[^\]]+\]\([^)]+\)/g) ?? [];
  const bullets = lines.filter((line) => /^\s*[-*]\s+\S/.test(line));
  return {
    valid: /^#\s+\S/.test(firstLine.trim()) && (sections.length > 0 || links.length > 0),
    hasTitle: /^#\s+\S/.test(firstLine.trim()),
    h1Count: lines.filter((line) => /^#\s+\S/.test(line)).length,
    hasBlockquote: lines.some((line) => /^>\s+\S/.test(line)),
    sectionCount: sections.length,
    linkCount: links.length,
    bulletCount: bullets.length,
    byteSize: Buffer.byteLength(body, 'utf8'),
    text: body.slice(0, LLMS_TEXT_LIMIT),
  };
}

/**
 * A redirect may legitimately move a site to HTTPS or to its `www` host. It
 * must not widen the audit to an unrelated domain: that both amplifies
 * requests against third parties and makes the artifact's origin ambiguous.
 */
export function isSameSiteRedirect(fromOrigin, toOrigin) {
  const from = new URL(fromOrigin);
  const to = new URL(toOrigin);
  const strip = (hostname) => hostname.toLowerCase().replace(/^www\./, '');
  if (strip(from.hostname) !== strip(to.hostname)) return false;
  if (from.port !== to.port) {
    const isDefaultPort = (port) => port === '' || port === '80' || port === '443';
    if (!isDefaultPort(from.port) || !isDefaultPort(to.port)) return false;
  }
  if (from.protocol === 'https:' && to.protocol === 'http:') return false;
  return true;
}

/**
 * Scan one site.
 *
 * @param {string} input Absolute http(s) URL of the site root or entry page.
 * @param {object} [options] Overrides for SCAN_DEFAULTS plus `transport`.
 * @returns {Promise<object>} JSON-serialisable scan artifact.
 */
export async function scanSite(input, options = {}) {
  const settings = { ...SCAN_DEFAULTS, ...options };
  // Defensive clamps: a bad option must not turn into an unbounded crawl.
  settings.userAgent = settings.userAgent || SCAN_DEFAULTS.userAgent;
  settings.maxPages = Math.max(1, Math.min(Math.trunc(Number(settings.maxPages) || SCAN_DEFAULTS.maxPages), 50));
  settings.maxBytes = Math.max(1024, Math.trunc(Number(settings.maxBytes) || SCAN_DEFAULTS.maxBytes));
  settings.timeoutMs = Math.max(100, Math.trunc(Number(settings.timeoutMs) || SCAN_DEFAULTS.timeoutMs));
  const rateLimit = Number(settings.rateLimitMs);
  settings.rateLimitMs = Math.max(0, Math.trunc(Number.isFinite(rateLimit) ? rateLimit : SCAN_DEFAULTS.rateLimitMs));
  const startedAt = settings.now ? new Date(settings.now) : new Date();
  if (!Number.isFinite(startedAt.getTime())) {
    throw new Error(`scanSite received an invalid reference time: ${String(settings.now)}`);
  }
  const transport = options.transport ?? createTransport({
    allowPrivate: settings.allowPrivate,
    insecureTls: settings.insecureTls,
    userAgent: settings.userAgent,
    timeoutMs: settings.timeoutMs,
    maxBytes: settings.maxBytes,
    rateLimitMs: settings.rateLimitMs,
    maxRedirects: settings.maxRedirects,
  });

  const errors = [];
  const requested = { count: 0 };

  const request = async (url, overrides = {}) => {
    requested.count += 1;
    try {
      return await transport.fetch(url, { ...overrides, signal: settings.signal });
    } catch (error) {
      errors.push({ url, code: error?.code ?? 'FETCH_ERROR', message: error?.message ?? String(error) });
      throw error;
    }
  };

  const startUrl = canonicalize(input);
  if (!startUrl) {
    throw new Error(`scanSite needs an absolute http(s) URL, got: ${String(input)}`);
  }

  let origin = new URL(startUrl).origin;
  let robotsUrl = new URL('/robots.txt', origin).href;
  let robotsText = '';
  let robots = null;
  let robotsFound = false;
  let robotsStatus = 0;
  let crawlDelay = settings.rateLimitMs;

  async function loadRobots(targetOrigin) {
    const url = new URL('/robots.txt', targetOrigin).href;
    try {
      const response = await request(url, { maxBytes: settings.robotsMaxBytes });
      const isHtml = /html/i.test(response.contentType ?? '');
      // An empty 200 robots.txt is valid and means "allow everything".
      const usable = response.status === 200 && !isHtml;
      return {
        url,
        status: response.status,
        found: usable,
        text: usable ? response.body.slice(0, ROBOTS_TEXT_LIMIT) : '',
        parsed: usable ? parseRobots(response.body) : parseRobots(''),
        contentType: response.contentType,
      };
    } catch {
      return { url, status: 0, found: false, text: '', parsed: parseRobots(''), contentType: '' };
    }
  }

  let loaded = await loadRobots(origin);
  robotsUrl = loaded.url;
  robotsStatus = loaded.status;
  robotsFound = loaded.found;
  robotsText = loaded.text;
  robots = loaded.parsed;
  crawlDelay = Math.max(settings.rateLimitMs, crawlDelayMs(robots, settings.userAgent));

  // RFC 9309: a robots.txt that cannot be served (5xx) must be treated as a
  // full disallow rather than as "no restrictions".
  const robotsUnreachable = settings.respectRobots && (robotsStatus === 0 || robotsStatus >= 500);
  const startAllowed = !settings.respectRobots
    || (!robotsUnreachable && isAllowed(robots, startUrl, settings.userAgent));

  const artifact = {
    version: SCAN_VERSION,
    scannedAt: startedAt.toISOString(),
    startUrl,
    origin,
    policy: {
      respectRobots: settings.respectRobots,
      maxPages: settings.maxPages,
      maxBytes: settings.maxBytes,
      timeoutMs: settings.timeoutMs,
      rateLimitMs: settings.rateLimitMs,
      userAgent: settings.userAgent,
      allowPrivate: settings.allowPrivate,
      signalProvided: Boolean(settings.signal),
    },
    robots: {
      url: robotsUrl,
      status: robotsStatus,
      found: robotsFound,
      blocksEverything: robotsFound ? blocksEverything(robots) : false,
      aiCrawlers: robotsFound ? aiCrawlerPolicy(robots, new URL(startUrl).pathname) : [],
      googlebot: robotsFound ? googlebotAccess(robots) : { allowed: true, imageAllowed: true },
      bingbot: robotsFound ? bingbotAccess(robots) : { allowed: true, previewAllowed: true },
      baiduspider: robotsFound ? baiduspiderAccess(robots) : { allowed: true, renderAllowed: true },
      crawlers: {
        'OAI-SearchBot': robotsFound ? crawlerAccess(robots, 'OAI-SearchBot') : { named: false, allowed: true },
        GPTBot: robotsFound ? crawlerAccess(robots, 'GPTBot') : { named: false, allowed: true },
        PerplexityBot: robotsFound ? crawlerAccess(robots, 'PerplexityBot') : { named: false, allowed: true },
        'Perplexity-User': robotsFound ? crawlerAccess(robots, 'Perplexity-User') : { named: false, allowed: true },
      },
      crawlDelayMs: robotsFound ? crawlDelayMs(robots, settings.userAgent) : 0,
      sitemapDeclarations: robots.sitemaps.slice(0, 10),
      unreachable: robotsUnreachable,
      text: robotsText,
    },
    sitemap: {
      url: null,
      status: 0,
      found: false,
      valid: false,
      declaredInRobots: false,
      urlCount: 0,
      urls: [],
      childSitemaps: 0,
      foreignDeclarations: 0,
    },
    llms: {
      url: new URL('/llms.txt', origin).href,
      status: 0,
      found: false,
      valid: false,
      hasTitle: false,
      h1Count: 0,
      hasBlockquote: false,
      sectionCount: 0,
      linkCount: 0,
      byteSize: 0,
      contentType: '',
      text: '',
    },
    // Edge facts that robots.txt cannot express: whether the declared-allowed
    // search crawlers can actually fetch the page, and what a missing URL returns.
    probes: [],
    soft404: { path: '/dsh-geo-missing-page-9f2c7d', status: 0, kind: null },
    blockedByRobots: !startAllowed,
    blockedReason: startAllowed ? null : robotsUnreachable ? 'robots-unreachable' : 'robots-disallow',
    pages: [],
    errors,
    stats: { requested: 0, bytes: 0, pages: 0 },
  };

  if (!startAllowed) {
    artifact.stats.requested = requested.count;
    return artifact;
  }

  const robotsAllows = (url) => !settings.respectRobots || isAllowed(robots, url, settings.userAgent);
  const applyCrawlDelay = () => {
    if (!transport.settings || !Number.isFinite(transport.settings.rateLimitMs)) return;
    // Honoured up to 5 s; a site cannot make an audit hang for minutes.
    transport.settings.rateLimitMs = Math.max(
      transport.settings.rateLimitMs,
      Math.min(crawlDelay, 5000),
    );
  };
  applyCrawlDelay();
  const recordError = (url, code, message) => {
    errors.push({ url, code, message });
  };

  const snapshotRobots = (extra = {}) => {
    artifact.robots = {
      url: robotsUrl,
      status: robotsStatus,
      found: robotsFound,
      blocksEverything: robotsFound ? blocksEverything(robots) : false,
      aiCrawlers: robotsFound ? aiCrawlerPolicy(robots, new URL(startUrl).pathname) : [],
      googlebot: robotsFound ? googlebotAccess(robots) : { allowed: true, imageAllowed: true },
      bingbot: robotsFound ? bingbotAccess(robots) : { allowed: true, previewAllowed: true },
      baiduspider: robotsFound ? baiduspiderAccess(robots) : { allowed: true, renderAllowed: true },
      crawlers: {
        'OAI-SearchBot': robotsFound ? crawlerAccess(robots, 'OAI-SearchBot') : { named: false, allowed: true },
        GPTBot: robotsFound ? crawlerAccess(robots, 'GPTBot') : { named: false, allowed: true },
        PerplexityBot: robotsFound ? crawlerAccess(robots, 'PerplexityBot') : { named: false, allowed: true },
        'Perplexity-User': robotsFound ? crawlerAccess(robots, 'Perplexity-User') : { named: false, allowed: true },
      },
      crawlDelayMs: robotsFound ? crawlDelayMs(robots, settings.userAgent) : 0,
      sitemapDeclarations: robots.sitemaps.slice(0, 10),
      unreachable: settings.respectRobots && (robotsStatus === 0 || robotsStatus >= 500),
      text: robotsText,
      ...extra,
    };
  };

  /**
   * Gate one URL against robots.txt. Moving to another origin (http -> https,
   * apex -> www) reloads that origin's robots before anything is fetched from
   * it; a 5xx/unreachable robots.txt denies the hop.
   */
  async function allowByRobots(candidateUrl) {
    if (!settings.respectRobots) return true;
    const candidateOrigin = new URL(candidateUrl).origin;
    if (candidateOrigin !== origin) {
      const reloaded = await loadRobots(candidateOrigin);
      origin = candidateOrigin;
      robots = reloaded.parsed;
      robotsUrl = reloaded.url;
      robotsFound = reloaded.found;
      robotsStatus = reloaded.status;
      robotsText = reloaded.text;
      crawlDelay = Math.max(settings.rateLimitMs, crawlDelayMs(robots, settings.userAgent));
      applyCrawlDelay();
      artifact.origin = origin;
      snapshotRobots({ originChangedTo: origin });
      if (reloaded.status === 0 || reloaded.status >= 500) return false;
    }
    if (robotsStatus === 0 || robotsStatus >= 500) return false;
    return isAllowed(robots, candidateUrl, settings.userAgent);
  }

  /**
   * Fetch a page while applying robots.txt to every redirect hop, and refusing
   * cross-site redirects. Returns the final response plus the hop history.
   */
  async function fetchPage(url, overrides = {}) {
    let current = url;
    const redirects = [];
    for (let hop = 0; hop <= settings.maxRedirects; hop += 1) {
      if (!(await allowByRobots(current))) {
        recordError(current, 'FETCH_BLOCKED_ROBOTS', 'robots.txt disallows this redirect target');
        throw new FetchError('FETCH_BLOCKED_ROBOTS', `robots.txt disallows ${current}`, { url: current });
      }
      const response = await request(current, { ...overrides, followRedirects: false });
      if (!response.location) return { response, redirects };
      const nextUrl = response.location;
      const fromOrigin = new URL(current).origin;
      const toOrigin = new URL(nextUrl).origin;
      if (fromOrigin !== toOrigin && !isSameSiteRedirect(fromOrigin, toOrigin)) {
        recordError(current, 'FETCH_CROSS_SITE_REDIRECT', `Refusing redirect to ${toOrigin}`);
        throw new FetchError('FETCH_CROSS_SITE_REDIRECT', `Refusing cross-site redirect to ${nextUrl}`, { url: current });
      }
      redirects.push({ from: current, to: nextUrl, status: response.status });
      current = nextUrl;
    }
    recordError(current, 'FETCH_TOO_MANY_REDIRECTS', `More than ${settings.maxRedirects} redirects`);
    throw new FetchError('FETCH_TOO_MANY_REDIRECTS', 'Redirect loop', { url: url });
  }

  // Sitemap: prefer a same-origin declaration, then /sitemap.xml.
  const sitemapCandidates = [];
  for (const declared of robots.sitemaps) {
    try {
      const parsed = new URL(declared, origin);
      if (parsed.origin === origin) sitemapCandidates.push(parsed.href);
      else artifact.sitemap.foreignDeclarations += 1;
    } catch {
      // Ignore malformed declarations.
    }
  }
  artifact.sitemap.declaredInRobots = sitemapCandidates.length > 0;
  sitemapCandidates.push(new URL('/sitemap.xml', origin).href);

  const sitemapUrls = [];
  let sitemapDeclaredUrl = null;
  for (const candidate of sitemapCandidates.slice(0, 3)) {
    if (!robotsAllows(candidate)) continue;
    let response;
    try {
      response = await request(candidate, { maxBytes: settings.sitemapMaxBytes });
    } catch {
      continue;
    }
    if (response.status !== 200 || !/<(urlset|sitemapindex)/i.test(response.body)) continue;
    sitemapDeclaredUrl = candidate;
    artifact.sitemap.status = response.status;
    artifact.sitemap.found = true;
    artifact.sitemap.contentType = response.contentType;
    const isIndex = /<sitemapindex/i.test(response.body);
    artifact.sitemap.isIndex = isIndex;
    let locs = parseLocUrls(response.body);

    if (isIndex) {
      const children = locs
        .map((loc) => {
          try {
            return new URL(loc, origin).href;
          } catch {
            return null;
          }
        })
        .filter((loc) => loc && new URL(loc).origin === origin)
        .slice(0, 2);
      artifact.sitemap.childSitemaps = children.length;
      const collected = [];
      for (const child of children) {
        if (!robotsAllows(child)) continue;
        try {
          const childResponse = await request(child, { maxBytes: settings.sitemapMaxBytes });
          if (childResponse.status === 200) collected.push(...parseLocUrls(childResponse.body));
        } catch {
          // A broken child sitemap should not abort the scan.
        }
      }
      locs = collected;
    }

    for (const loc of locs) {
      try {
        if (new URL(loc).origin === origin) sitemapUrls.push(canonicalize(loc));
      } catch {
        // Ignore malformed <loc> values.
      }
    }
    break;
  }

  artifact.sitemap.url = sitemapDeclaredUrl;
  artifact.sitemap.valid = sitemapUrls.length > 0;
  artifact.sitemap.urlCount = sitemapUrls.length;
  const uniqueSitemapUrls = [...new Set(sitemapUrls)];
  artifact.sitemap.urls = uniqueSitemapUrls.slice(0, SITEMAP_URL_LIMIT);
  artifact.sitemap.urlsTruncated = sitemapUrls.length >= SITEMAP_URL_LIMIT
    || uniqueSitemapUrls.length > artifact.sitemap.urls.length;

  // llms.txt: the machine-facing manifest for LLM agents. It is a normal
  // resource, so robots.txt applies to it like to every other URL.
  const llmsUrl = new URL('/llms.txt', origin).href;
  if (!robotsAllows(llmsUrl)) {
    artifact.llms = { ...artifact.llms, blockedByRobots: true };
  } else {
    try {
      const response = await request(llmsUrl, { maxBytes: settings.llmsMaxBytes });
      if (response.status === 200 && response.body.trim().length > 0 && !/html/i.test(response.contentType ?? '')) {
        const parsed = parseLlms(response.body);
        artifact.llms = {
          url: llmsUrl,
          status: response.status,
          found: true,
          contentType: response.contentType ?? '',
          ...parsed,
        };
      } else {
        artifact.llms.status = response.status;
      }
    } catch {
      // Missing llms.txt is a finding, not a scan failure.
    }
  }

  // Edge probe: robots.txt is a declaration; it does not prove delivery. Ask for
  // the entry page as each documented AI-search crawler and record what the edge
  // actually returns. A crawler the site deliberately disallows is skipped here —
  // the crawler-policy rule already reports that decision.
  if (settings.probeCrawlers !== false) {
    for (const agent of ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot', 'Applebot']) {
      const allowedByRobots = !settings.respectRobots || isAllowed(robots, startUrl, agent);
      const probe = { agent, status: 0, allowedByRobots, blocked: false, challenge: false, skipped: null };
      if (!allowedByRobots) {
        probe.skipped = 'robots-disallow';
        artifact.probes.push(probe);
        continue;
      }
      try {
        // No redirect following: the probe asks the edge for the entry page and
        // nothing else. A 3xx means the edge answered (and did not block), and
        // following it would widen the crawl scope behind the audit's back.
        const response = await request(startUrl, {
          userAgent: `${agent}/1.0`,
          maxBytes: 256_000,
          followRedirects: false,
        });
        probe.status = response.status;
        const headers = response.headers ?? {};
        probe.challenge = headers['cf-mitigated'] !== undefined
          || /just a moment|checking your browser|attention required|verify you are human|cf-challenge|enable javascript and cookies/i.test(String(response.body ?? ''));
        probe.blocked = [403, 429, 503].includes(response.status);
      } catch (error) {
        probe.status = 0;
        probe.error = error?.code ?? 'FETCH_ERROR';
      }
      artifact.probes.push(probe);
    }
  }

  // A URL that does not exist should say so with a 404/410. A 200 that renders a
  // "not found" page (or an SPA fallback) is a soft 404: crawlers index it and
  // waste budget on pages that do not exist.
  const missingUrl = new URL(artifact.soft404.path, origin).href;
  if (!robotsAllows(missingUrl)) {
    artifact.soft404.kind = 'blocked';
  } else {
    try {
      const response = await request(missingUrl, { maxBytes: 128_000 });
      artifact.soft404.status = response.status;
      const body = String(response.body ?? '');
      if (response.redirects.length > 0) artifact.soft404.kind = 'redirect';
      else if (response.status === 404 || response.status === 410) artifact.soft404.kind = 'missing';
      else if (response.status >= 200 && response.status < 300) {
        artifact.soft404.kind = /(not found|404|页面不存在|找不到|无法找到|does not exist)/i.test(body) ? 'soft' : 'ok-looking';
      } else artifact.soft404.kind = 'error';
    } catch {
      artifact.soft404.kind = 'error';
    }
  }

  // Crawl from the entry page, breadth-first, respecting robots for each fetch.
  const queue = [{ url: startUrl, depth: 0 }];
  const seen = new Set([startUrl]);
  const pages = [];

  while (queue.length > 0 && pages.length < settings.maxPages) {
    if (settings.signal?.aborted) {
      throw new FetchError('FETCH_ABORTED', 'Scan aborted', { url: startUrl });
    }
    const next = queue.shift();
    if (!robotsAllows(next.url)) continue;

    let pageResult;
    try {
      pageResult = await fetchPage(next.url, { maxBytes: settings.maxBytes });
    } catch {
      continue;
    }
    const { response } = pageResult;
    const redirects = pageResult.redirects;

    const finalUrl = canonicalize(response.url) ?? next.url;
    const finalOrigin = new URL(finalUrl).origin;

    if (pages.some((existing) => existing.url === finalUrl)) continue;
    seen.add(finalUrl);

    const contentType = response.contentType ?? '';
    const isHtmlPage = looksLikeHtml(contentType, response.body);
    const page = {
      requestedUrl: next.url,
      url: finalUrl,
      path: new URL(finalUrl).pathname,
      depth: next.depth,
      status: response.status,
      ok: response.status >= 200 && response.status < 300,
      contentType,
      bytes: response.bytes,
      truncated: response.truncated,
      redirects,
      headers: pickHeaders(response.headers),
      facts: null,
    };

    if (page.ok && isHtmlPage) {
      let facts = null;
      try {
        facts = analyzeHtml(response.body, finalUrl);
        if (facts.text.length > PAGE_TEXT_LIMIT) {
          facts.text = `${facts.text.slice(0, PAGE_TEXT_LIMIT)}…`;
          facts.textTruncated = true;
        }
        page.facts = facts;
      } catch (error) {
        page.factsError = `${error?.name ?? 'Error'}: ${error?.message ?? error}`.slice(0, 200);
      }

      if (facts && pages.length + 1 < settings.maxPages) {
        const queueLimit = Math.max(50, settings.maxPages * 20);
        for (const link of facts.internalLinks) {
          if (queue.length >= queueLimit) break;
          const target = canonicalize(link.href);
          if (!target || seen.has(target)) continue;
          const parsed = new URL(target);
          if (parsed.origin !== origin && parsed.origin !== finalOrigin) continue;
          if (HTML_ASSET.test(parsed.pathname)) continue;
          seen.add(target);
          queue.push({ url: target, depth: next.depth + 1 });
        }
      }
    }

    pages.push(page);
  }

  // Fill leftover slots from the sitemap, in document order, still obeying robots.
  if (pages.length < settings.maxPages && sitemapUrls.length > 0) {
    for (const candidate of sitemapUrls) {
      if (settings.signal?.aborted) {
        throw new FetchError('FETCH_ABORTED', 'Scan aborted', { url: startUrl });
      }
      if (pages.length >= settings.maxPages) break;
      const target = canonicalize(candidate);
      if (!target || seen.has(target)) continue;
      const parsed = new URL(target);
      if (parsed.origin !== origin) continue;
      if (HTML_ASSET.test(parsed.pathname)) continue;
      seen.add(target);
      if (!robotsAllows(target)) continue;
      let pageResult;
      try {
        pageResult = await fetchPage(target, { maxBytes: settings.maxBytes });
      } catch {
        continue;
      }
      const { response } = pageResult;
      const finalUrl = canonicalize(response.url) ?? target;
      if (pages.some((existing) => existing.url === finalUrl)) continue;
      const isHtmlPage = looksLikeHtml(response.contentType, response.body);
      const page = {
        requestedUrl: target,
        url: finalUrl,
        path: new URL(finalUrl).pathname,
        depth: 1,
        status: response.status,
        ok: response.status >= 200 && response.status < 300,
        contentType: response.contentType ?? '',
        bytes: response.bytes,
        truncated: response.truncated,
        redirects: pageResult.redirects,
        headers: pickHeaders(response.headers),
        facts: null,
      };
      if (page.ok && isHtmlPage) {
        try {
          const facts = analyzeHtml(response.body, finalUrl);
          if (facts.text.length > PAGE_TEXT_LIMIT) {
            facts.text = `${facts.text.slice(0, PAGE_TEXT_LIMIT)}…`;
            facts.textTruncated = true;
          }
          page.facts = facts;
        } catch (error) {
          page.factsError = `${error?.name ?? 'Error'}: ${error?.message ?? error}`.slice(0, 200);
        }
      }
      pages.push(page);
    }
  }

  artifact.pages = pages;
  artifact.errors = errors;
  artifact.stats = {
    requested: requested.count,
    bytes: pages.reduce((sum, page) => sum + page.bytes, 0),
    pages: pages.length,
  };
  artifact.fetchedOrigins = [...new Set(pages.map((page) => new URL(page.url).origin))];

  return artifact;
}
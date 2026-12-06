/**
 * End-to-end fixture tests: scan -> score, pinned totals, determinism, and
 * robots.txt behaviour. These are the regression anchor for "scores are
 * reproducible": if a rule or a fixture changes, the pinned numbers move.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { isSameSiteRedirect, scanSite } from '../lib/scan.js';
import { scoreScan } from '../lib/score.js';
import { FIXTURE_SCAN_OPTIONS, startFixtureServer } from './fixtures/server.js';
import { FIXTURES } from '../scripts/gen-docs.mjs';

const EXPECTED = {
  'good-static': { total: 100, grade: 'A+', pages: 5 },
  'bad-spa': { total: 35.1, grade: 'F', pages: 1 },
  'bad-robots': { total: 77.2, grade: 'B', pages: 5 },
  // Identical to good-static except for the entity graph: split @ids, a
  // person/company @id collision, work URLs in sameAs, a name the page never
  // shows. Everything else still passes, so the delta is attributable.
  'bad-entity': { total: 94.7, grade: 'A+', pages: 5 },
  // Same as good-static except that the entry page opts out of snippets, which
  // is how a site silently removes itself from AI answers.
  'bad-preview': { total: 98.6, grade: 'A+', pages: 5 },
};

async function scanFixture(name, options = {}) {
  const server = await startFixtureServer(name, options.server);
  try {
    const scan = await scanSite(server.url(options.startPath ?? '/'), { ...FIXTURE_SCAN_OPTIONS, ...options.scan });
    const report = scoreScan(scan, { now: FIXTURE_SCAN_OPTIONS.now });
    return { scan, report, requests: server.requests };
  } finally {
    await server.close();
  }
}

test('the generated rule doc lists the same fixture baselines as the tests', () => {
  // Two files hold fixture numbers: this test's EXPECTED and the doc generator's
  // FIXTURES. They drifted once (docs said 32.4 while the suite pinned 33.4) and
  // the doc-sync test could not see it, because it compares generator output to
  // generator output. Reconcile the two sources here.
  assert.equal(FIXTURES.length, Object.keys(EXPECTED).length);
  for (const fixture of FIXTURES) {
    const expected = EXPECTED[fixture.name];
    assert.ok(expected, `generated doc lists an untested fixture: ${fixture.name}`);
    assert.equal(Number(fixture.total), expected.total, `${fixture.name} total in docs/RULES.md`);
    assert.equal(fixture.grade, expected.grade, `${fixture.name} grade in docs/RULES.md`);
    assert.equal(fixture.pages, expected.pages, `${fixture.name} page count in docs/RULES.md`);
  }
});

test('fixture scores are pinned and reproducible', async () => {
  for (const [name, expected] of Object.entries(EXPECTED)) {
    const { scan, report } = await scanFixture(name);
    assert.equal(report.total, expected.total, `${name} total`);
    assert.equal(report.grade, expected.grade, `${name} grade`);
    assert.equal(scan.pages.length, expected.pages, `${name} page count`);
    assert.equal(report.findings.length, 65, `${name} finding count`);
  }
});

test('good-static passes every rule and exposes the machine surfaces', async () => {
  const { scan, report } = await scanFixture('good-static');
  assert.equal(report.counts.pass, 61);
  assert.equal(report.counts.fail, 0);
  assert.equal(report.counts.warn, 0);
  assert.ok(report.findings.every((finding) => finding.status === 'pass' || finding.status === 'skip'));

  assert.equal(scan.robots.found, true);
  assert.equal(scan.robots.blocksEverything, false);
  const allowedAgents = scan.robots.aiCrawlers.filter((entry) => entry.status === 'allow');
  assert.ok(allowedAgents.length >= 5, 'AI crawlers explicitly allowed');
  assert.equal(scan.sitemap.valid, true);
  assert.equal(scan.sitemap.urlCount, 5);
  assert.equal(scan.sitemap.declaredInRobots, true);
  assert.deepEqual(scan.robots.googlebot, { allowed: true, imageAllowed: true });
  assert.equal(scan.llms.valid, true);
  assert.ok(scan.llms.sectionCount >= 2);
  assert.ok(scan.llms.linkCount >= 3);

  const primary = scan.pages.find((page) => page.depth === 0);
  assert.ok(primary.facts.canonical.endsWith('/'));
  assert.equal(primary.facts.lang, 'zh-CN');
  assert.ok(primary.facts.jsonLdTypes.includes('Organization'));
  assert.ok(scan.pages.every((page) => page.status === 200));
});

test('bad-spa is an unreadable shell for non-JS crawlers', async () => {
  const { scan, report } = await scanFixture('bad-spa');
  const primary = scan.pages[0];
  assert.equal(primary.facts.jsShell, true);
  assert.ok(primary.facts.textLength < 100);
  assert.equal(primary.facts.headings.length, 0);
  assert.equal(primary.facts.internalLinks.length, 0);
  assert.equal(scan.robots.found, false);
  assert.equal(scan.sitemap.found, false);
  assert.equal(scan.llms.found, false);

  const raw = report.findings.find((finding) => finding.id === 'parse.raw-content');
  assert.equal(raw.status, 'fail');
  const manifest = report.dimensions.find((dimension) => dimension.id === 'manifest');
  assert.equal(manifest.score, 0);
  assert.equal(manifest.scored, false);
  assert.ok(report.total < 40);
});

test('bad-robots blocks AI agents while the page itself is readable', async () => {
  const { scan, report } = await scanFixture('bad-robots');
  assert.equal(scan.robots.found, true);
  const named = scan.robots.aiCrawlers.filter((entry) => entry.status !== 'unmentioned');
  assert.equal(named.length, 5);
  assert.ok(named.every((entry) => entry.status === 'deny'));
  assert.equal(scan.sitemap.found, false);
  assert.equal(scan.llms.found, false);
  assert.equal(scan.pages[0].facts.jsonLdTypes.length, 0);

  const aiPolicy = report.findings.find((finding) => finding.id === 'disc.ai-crawler-policy');
  assert.equal(aiPolicy.status, 'warn');
  assert.equal(report.findings.find((finding) => finding.id === 'disc.googlebot-accessible').status, 'pass');
  const raw = report.findings.find((finding) => finding.id === 'parse.raw-content');
  assert.equal(raw.status, 'pass');
  assert.ok(report.total < EXPECTED['good-static'].total);
  assert.ok(report.total > EXPECTED['bad-spa'].total);
});

test('scanning the same fixture twice produces an identical artifact', async () => {
  const server = await startFixtureServer('good-static');
  try {
    const options = { ...FIXTURE_SCAN_OPTIONS };
    const first = await scanSite(server.url('/'), options);
    const second = await scanSite(server.url('/'), options);
    assert.deepEqual(second, first);
  } finally {
    await server.close();
  }
});

test('robots.txt is obeyed before any page request, and can be bypassed explicitly', async () => {
  const routes = {
    '/robots.txt': { body: 'User-agent: *\nDisallow: /\n' },
    '/': { body: '<!doctype html><html><head><title>Blocked</title></head><body><h1>hi</h1></body></html>' },
  };

  const blocked = await scanFixture('bad-spa', { server: { routes } });
  assert.equal(blocked.scan.blockedByRobots, true);
  assert.equal(blocked.scan.pages.length, 0);
  assert.deepEqual(blocked.requests.map((request) => request.path), ['/robots.txt']);
  assert.equal(blocked.report.blockedByRobots, true);
  assert.equal(blocked.report.findings.find((finding) => finding.id === 'disc.indexable').status, 'fail');

  const bypassed = await scanFixture('bad-spa', { server: { routes }, scan: { respectRobots: false } });
  assert.equal(bypassed.scan.blockedByRobots, false);
  assert.equal(bypassed.scan.pages.length, 1);
  assert.ok(bypassed.requests.some((request) => request.path === '/'));
});

test('a 5xx robots.txt is treated as a full disallow (RFC 9309)', async () => {
  const routes = { '/robots.txt': { status: 503, body: 'maintenance' } };
  const { scan, requests } = await scanFixture('good-static', { server: { routes } });
  assert.equal(scan.blockedByRobots, true);
  assert.equal(scan.blockedReason, 'robots-unreachable');
  assert.equal(scan.pages.length, 0);
  assert.deepEqual(requests.map((request) => request.path), ['/robots.txt']);
});

test('robots.txt also gates /llms.txt', async () => {
  const routes = { '/robots.txt': { body: 'User-agent: *\nDisallow: /llms.txt\n' } };
  const { scan, report, requests } = await scanFixture('good-static', { server: { routes } });
  assert.equal(scan.llms.found, false);
  assert.equal(scan.llms.blockedByRobots, true);
  assert.ok(!requests.some((request) => request.path === '/llms.txt'));
  assert.equal(
    report.findings.find((finding) => finding.id === 'manifest.llms-txt').status,
    'skip',
  );
});

test('cross-site redirects are refused instead of widening the crawl scope', async () => {
  const routes = {
    '/': { status: 302, headers: { location: '{{LOCALHOST_ORIGIN}}/about.html' }, body: '' },
  };
  const { scan, requests } = await scanFixture('bad-spa', { server: { routes } });
  assert.equal(scan.pages.length, 0);
  assert.ok(scan.errors.some((error) => error.code === 'FETCH_CROSS_SITE_REDIRECT'), JSON.stringify(scan.errors));
  assert.ok(!requests.some((request) => request.path === '/about.html'));
  assert.ok(scan.origin.startsWith('https://127.0.0.1:'), scan.origin);
});

test('robots.txt is checked on every redirect hop before the request', async () => {
  const routes = {
    '/robots.txt': { body: 'User-agent: *\nDisallow: /secret\n' },
    '/start': { status: 302, headers: { location: '/secret' }, body: '' },
    '/secret': { body: '<!doctype html><html><body><h1>secret</h1></body></html>' },
  };
  const { scan, requests } = await scanFixture('bad-spa', { server: { routes }, startPath: '/start' });
  assert.equal(scan.pages.length, 0);
  assert.ok(scan.errors.some((error) => error.code === 'FETCH_BLOCKED_ROBOTS'), JSON.stringify(scan.errors));
  assert.ok(!requests.some((request) => request.path === '/secret'));
});

test('same-site redirect policy allows https/www upgrades and refuses everything else', () => {
  assert.equal(isSameSiteRedirect('https://example.com', 'https://www.example.com'), true);
  assert.equal(isSameSiteRedirect('http://example.com', 'https://example.com'), true);
  assert.equal(isSameSiteRedirect('https://example.com', 'https://example.com'), true);
  assert.equal(isSameSiteRedirect('https://example.com', 'https://example.org'), false);
  assert.equal(isSameSiteRedirect('https://example.com', 'https://cdn.example.com'), false);
  assert.equal(isSameSiteRedirect('https://example.com', 'http://example.com'), false);
  assert.equal(isSameSiteRedirect('https://example.com:8443', 'https://example.com'), false);
  assert.equal(isSameSiteRedirect('http://example.com:80', 'https://example.com:443'), true);
});

test('a non-HTML entry page yields clean findings, not rule exceptions', async () => {
  const routes = { '/': { body: 'plain text only', type: 'text/plain; charset=utf-8' } };
  const { scan, report } = await scanFixture('bad-spa', { server: { routes } });
  assert.equal(scan.pages[0].facts, null);
  assert.ok(!report.findings.some((finding) => /Rule execution error/.test(finding.evidence)), JSON.stringify(
    report.findings.filter((finding) => /Rule execution error/.test(finding.evidence)),
  ));
  assert.ok(report.total < 15);
});

test('an empty 200 robots.txt is valid and means allow-all', async () => {
  const routes = { '/robots.txt': { body: '', type: 'text/plain; charset=utf-8' } };
  const { scan, report } = await scanFixture('bad-spa', { server: { routes } });
  assert.equal(scan.robots.found, true);
  assert.equal(scan.robots.status, 200);
  assert.equal(scan.pages.length, 1);
  assert.equal(report.findings.find((finding) => finding.id === 'disc.robots-present').status, 'pass');
});

test('maxPages bounds the crawl and sitemap fills the remaining slots', async () => {
  const { scan } = await scanFixture('good-static', { scan: { maxPages: 2 } });
  assert.equal(scan.pages.length, 2);
  assert.equal(scan.pages[0].depth, 0);
  // Pages are bounded by maxPages; the fixed overhead is robots + sitemap +
  // llms.txt + four crawler probes + one soft-404 probe.
  assert.ok(scan.stats.requested <= 11, `bounded requests, got ${scan.stats.requested}`);
});
test('bad-entity isolates the four entity-graph rules', async () => {
  const { report } = await scanFixture('bad-entity');
  const status = new Map(report.findings.map((finding) => [finding.id, finding.status]));

  assert.equal(status.get('trust.entity-id-single'), 'fail');
  assert.equal(status.get('trust.entity-type-clash'), 'fail');
  assert.equal(status.get('trust.sameas-hygiene'), 'fail');
  assert.equal(status.get('trust.entity-name-visible'), 'warn');
  assert.equal(status.get('trust.entity-id-resolves'), 'fail');

  // The fixture differs from good-static only in its entity graph, so nothing
  // else may regress — otherwise the pinned total would hide two causes.
  const entityRules = new Set(['trust.entity-id-single', 'trust.entity-type-clash', 'trust.sameas-hygiene', 'trust.entity-name-visible', 'trust.entity-id-resolves']);
  for (const finding of report.findings) {
    if (entityRules.has(finding.id)) continue;
    assert.ok(['pass', 'skip'].includes(finding.status), `${finding.id} should be pass/skip, was ${finding.status}`);
  }
});

test('bad-preview isolates the snippet-control gate', async () => {
  const { report } = await scanFixture('bad-preview');
  const status = new Map(report.findings.map((finding) => [finding.id, finding.status]));

  assert.equal(status.get('disc.ai-preview-controls'), 'fail');
  // The fixture is good-static plus a robots meta line, so nothing else may move.
  for (const finding of report.findings) {
    if (finding.id === 'disc.ai-preview-controls') continue;
    assert.ok(['pass', 'skip'].includes(finding.status), `${finding.id} should be pass/skip, was ${finding.status}`);
  }
});

test('snippet controls are read from meta, header and data-nosnippet', async () => {
  const page = (head, body = '<main><h1>测试</h1><p>正文内容，用来检查展示控制。</p></main>') => `<!doctype html><html lang="zh"><head><title>展示控制测试</title>${head}</head><body>${body}</body></html>`;

  async function statusFor(html, serverOptions = {}) {
    const server = await startFixtureServer('bad-spa', {
      routes: { '/': { body: html, type: 'text/html; charset=utf-8' } },
      ...serverOptions,
    });
    try {
      const scan = await scanSite(server.url('/'), { ...FIXTURE_SCAN_OPTIONS });
      const report = scoreScan(scan, { now: FIXTURE_SCAN_OPTIONS.now });
      return report.findings.find((finding) => finding.id === 'disc.ai-preview-controls');
    } finally {
      await server.close();
    }
  }

  const clean = await statusFor(page('<meta name="robots" content="index, follow">'));
  assert.equal(clean.status, 'pass');

  const nosnippet = await statusFor(page('<meta name="robots" content="index, nosnippet">'));
  assert.equal(nosnippet.status, 'fail');
  assert.match(nosnippet.evidence, /nosnippet/);

  const maxZero = await statusFor(page('<meta name="robots" content="index, max-snippet:0">'));
  assert.equal(maxZero.status, 'fail');
  assert.match(maxZero.evidence, /max-snippet:0/);

  const header = await statusFor(page(''), { headers: { 'x-robots-tag': 'nosnippet' } });
  assert.equal(header.status, 'fail');

  const fragmented = await statusFor(page('', '<main><h1>测试</h1><p>正文。</p><div data-nosnippet>敏感段落</div></main>'));
  assert.equal(fragmented.status, 'warn');
  assert.match(fragmented.evidence, /data-nosnippet/);
});

test('robots and snippet controls are read the way Google reads them', async () => {
  const page = (head, bodyAttrs = '', inner = '<main><h1>测试</h1><p>正文内容，用来检查展示控制。</p></main>') => `<!doctype html><html lang="zh"><head><title>展示控制测试</title>${head}</head><body${bodyAttrs}>${inner}</body></html>`;

  async function findingsFor(html, serverOptions = {}) {
    const server = await startFixtureServer('bad-spa', {
      routes: { '/': { body: html, type: 'text/html; charset=utf-8' } },
      ...serverOptions,
    });
    try {
      const scan = await scanSite(server.url('/'), { ...FIXTURE_SCAN_OPTIONS });
      const report = scoreScan(scan, { now: FIXTURE_SCAN_OPTIONS.now });
      return {
        preview: report.findings.find((finding) => finding.id === 'disc.ai-preview-controls'),
        indexable: report.findings.find((finding) => finding.id === 'disc.indexable'),
      };
    } finally {
      await server.close();
    }
  }

  // `none` is the documented shorthand for noindex, nofollow.
  const none = await findingsFor(page('<meta name="robots" content="none">'));
  assert.equal(none.indexable.status, 'fail');
  assert.equal(none.preview.status, 'skip', 'an unindexable page is not a snippet-control defect');

  // The googlebot meta is the most specific control for Google.
  const googlebotMeta = await findingsFor(page('<meta name="googlebot" content="index, nosnippet">'));
  assert.equal(googlebotMeta.preview.status, 'fail');
  assert.match(googlebotMeta.preview.evidence, /nosnippet/);

  // Several robots tags: the most restrictive wins, so the first must not mask
  // a later one.
  const duplicated = await findingsFor(page('<meta name="robots" content="index, follow"><meta name="robots" content="nosnippet">'));
  assert.equal(duplicated.preview.status, 'fail');

  // A directive scoped to another crawler is not a Google directive.
  const scoped = await findingsFor(page(''), { headers: { 'x-robots-tag': 'bingbot: nosnippet, bingbot: noindex' } });
  assert.equal(scoped.preview.status, 'pass');
  assert.equal(scoped.indexable.status, 'pass');

  const scopedGoogle = await findingsFor(page(''), { headers: { 'x-robots-tag': 'googlebot: nosnippet' } });
  assert.equal(scopedGoogle.preview.status, 'fail');

  // -1 means no limit, not zero.
  const unlimited = await findingsFor(page('<meta name="robots" content="index, max-snippet:-1">'));
  assert.equal(unlimited.preview.status, 'pass');

  // Marking the whole body is a page-wide opt-out, graded like nosnippet.
  const wholeBody = await findingsFor(page('', ' data-nosnippet'));
  assert.equal(wholeBody.preview.status, 'fail');
  assert.match(wholeBody.preview.evidence, /covered by data-nosnippet/);
});

test('crawler probe verdicts are graded as reachability, with the spoofed-UA caveat', async () => {
  const { scan } = await scanFixture('bad-spa');
  const score = (probes) => scoreScan({ ...structuredClone(scan), probes }, { now: FIXTURE_SCAN_OPTIONS.now });
  const finding = (report) => report.findings.find((entry) => entry.id === 'disc.ai-crawler-reachability');

  const blocked = finding(score([{ agent: 'OAI-SearchBot', status: 403, blocked: true, challenge: false }]));
  assert.equal(blocked.status, 'fail');
  assert.match(blocked.evidence, /403/);
  assert.match(blocked.evidence, /auditing machine's IP/, 'a probe from our own IP is evidence, not proof');

  const challenged = finding(score([{ agent: 'Claude-SearchBot', status: 200, blocked: false, challenge: true }]));
  assert.equal(challenged.status, 'warn');
  assert.match(challenged.evidence, /bot challenge page/);

  const clean = finding(score([{ agent: 'PerplexityBot', status: 200, blocked: false, challenge: false }]));
  assert.equal(clean.status, 'pass');

  const silent = finding(score([{ agent: 'Applebot', status: 0, blocked: false, challenge: false }]));
  assert.equal(silent.status, 'warn');
});

test('a 200 page for a missing URL is reported as a soft 404', async () => {
  const soft = await scanFixture('bad-spa', {
    server: { routes: { '/dsh-geo-missing-page-9f2c7d': { body: '<!doctype html><html><body><h1>页面不存在</h1></body></html>', type: 'text/html; charset=utf-8' } } },
  });
  assert.equal(soft.scan.soft404.kind, 'soft');
  const softFinding = soft.report.findings.find((finding) => finding.id === 'disc.soft-404');
  assert.equal(softFinding.status, 'fail');
  assert.match(softFinding.evidence, /soft 404/);

  const redirect = await scanFixture('bad-spa', {
    server: { routes: { '/dsh-geo-missing-page-9f2c7d': { status: 302, headers: { location: '/' }, body: '' } } },
  });
  assert.equal(redirect.scan.soft404.kind, 'redirect');
  assert.equal(redirect.report.findings.find((finding) => finding.id === 'disc.soft-404').status, 'warn');
});

test('canonical and sitemap hosts are checked against the entry host', async () => {
  const { scan } = await scanFixture('good-static');
  const score = (mutate) => {
    const copy = structuredClone(scan);
    mutate(copy);
    return scoreScan(copy, { now: FIXTURE_SCAN_OPTIONS.now }).findings
      .find((finding) => finding.id === 'disc.host-consistency');
  };

  const preview = score((copy) => {
    copy.startUrl = 'https://example.test/';
    copy.sitemap.urls = ['https://project.vercel.app/page'];
  });
  assert.equal(preview.status, 'fail');
  assert.match(preview.evidence, /vercel\.app/);

  // A site that legitimately runs on a preview-style host (a GitHub Pages
  // project, say) is consistent with itself and must not be flagged.
  const selfHosted = score((copy) => {
    copy.startUrl = 'https://project.github.io/';
    copy.pages = copy.pages.map((page) => ({ ...page, facts: { ...page.facts, canonical: 'https://project.github.io/page' } }));
    copy.sitemap.urls = ['https://project.github.io/page'];
  });
  assert.equal(selfHosted.status, 'pass');

  // canonical alone is enough to fail: the sitemap branch is not the only path.
  const canonicalOnly = score((copy) => {
    copy.startUrl = 'https://example.test/';
    copy.sitemap.urls = [];
    copy.pages = copy.pages.map((page) => ({ ...page, facts: { ...page.facts, canonical: 'https://preview.vercel.app/page' } }));
  });
  assert.equal(canonicalOnly.status, 'fail');
  assert.match(canonicalOnly.evidence, /canonical/);

  // www is the same host for this purpose.
  const www = score((copy) => {
    copy.startUrl = 'https://example.test/';
    copy.sitemap.urls = [];
    copy.pages = copy.pages.map((page) => ({ ...page, facts: { ...page.facts, canonical: 'https://www.example.test/page' } }));
  });
  assert.equal(www.status, 'pass');

  const otherDomain = score((copy) => {
    copy.startUrl = 'https://example.test/';
    copy.pages = copy.pages.map((page) => ({ ...page, facts: { ...page.facts, canonical: null } }));
    copy.sitemap.urls = ['https://docs.example.test/page'];
  });
  assert.equal(otherDomain.status, 'warn');
  assert.match(otherDomain.evidence, /docs\.example\.test/);
});

test('llms.txt depth is judged on size and a single H1', async () => {
  const big = `# Big index\n\n> summary\n\n# Second title\n\n${'- [item](https://example.test/page): description\n'.repeat(800)}`;
  const result = await scanFixture('good-static', {
    server: { routes: { '/llms.txt': { body: big, type: 'text/plain; charset=utf-8' } } },
  });
  const finding = result.report.findings.find((entry) => entry.id === 'manifest.llms-structure');
  assert.equal(finding.status, 'warn');
  assert.match(finding.evidence, /15 KB/);
  assert.match(finding.evidence, /level-one headings/);
});

test('the scanner probes as the documented crawler UAs and grades what the edge returns', async () => {
  const html = '<!doctype html><html><head><title>edge</title></head><body><h1>edge</h1><p>正文内容足够长，用于评分。</p></body></html>';
  const routes = {
    '/': {
      body: html,
      type: 'text/html; charset=utf-8',
      agents: [
        { match: 'OAI-SearchBot', status: 403, body: 'blocked' },
        { match: 'Claude-SearchBot', status: 404, body: 'not here' },
        { match: 'PerplexityBot', status: 429, body: 'slow down' },
        { match: 'Applebot', status: 500, body: 'oops' },
      ],
    },
  };
  const { scan, report, requests } = await scanFixture('bad-spa', { server: { routes } });

  const status = Object.fromEntries(scan.probes.map((probe) => [probe.agent, probe.status]));
  assert.deepEqual(status, { 'OAI-SearchBot': 403, 'Claude-SearchBot': 404, PerplexityBot: 429, Applebot: 500 });
  // The probes must carry the crawler UA, not the audit UA.
  for (const agent of ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot', 'Applebot']) {
    assert.ok(requests.some((request) => request.path === '/' && request.userAgent.includes(`${agent}/1.0`)), `${agent} UA not sent`);
  }
  const finding = report.findings.find((entry) => entry.id === 'disc.ai-crawler-reachability');
  assert.equal(finding.status, 'fail');
  assert.match(finding.evidence, /403/);
  assert.match(finding.evidence, /404/);
  assert.match(finding.evidence, /500/);
});

test('probes do not follow redirects and a robots-disallowed crawler is skipped', async () => {
  const html = '<!doctype html><html><head><title>edge</title></head><body><h1>edge</h1><p>正文内容。</p></body></html>';
  const routes = {
    '/robots.txt': { body: 'User-agent: Claude-SearchBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n' },
    '/': { body: html, type: 'text/html; charset=utf-8' },
    '/landing': { body: 'landing', type: 'text/html; charset=utf-8' },
  };
  const { scan, requests } = await scanFixture('bad-spa', { server: { routes } });
  const byAgent = new Map(scan.probes.map((probe) => [probe.agent, probe]));
  assert.equal(byAgent.get('Claude-SearchBot').skipped, 'robots-disallow');
  assert.ok(!requests.some((request) => request.path === '/' && request.userAgent.includes('Claude-SearchBot')), 'a disallowed crawler must not be probed');

  // Redirecting probes: no follow, so the landing page is never requested as a bot.
  const redirects = await scanFixture('bad-spa', {
    server: {
      routes: {
        '/': {
          body: '',
          agents: [
            { match: 'OAI-SearchBot', status: 302, headers: { location: '{{ORIGIN}}/landing' }, body: '' },
          ],
        },
      },
    },
  });
  const oai = redirects.scan.probes.find((probe) => probe.agent === 'OAI-SearchBot');
  assert.equal(oai.status, 302);
  assert.equal(oai.redirect, 'same-origin');
  assert.ok(!redirects.requests.some((request) => request.path === '/landing' && request.userAgent.includes('OAI-SearchBot')));
});

test('the soft-404 probe never follows the redirect it finds', async () => {
  const result = await scanFixture('bad-spa', {
    server: {
      routes: {
        '/dsh-geo-missing-page-9f2c7d': { status: 302, headers: { location: '{{ORIGIN}}/pricing' }, body: '' },
        '/pricing': { body: 'pricing page', type: 'text/html; charset=utf-8' },
      },
    },
  });
  assert.equal(result.scan.soft404.kind, 'redirect');
  assert.ok(!result.requests.some((request) => request.path === '/pricing' && request.status > 0), 'missing-path redirect must not be followed');
});

test('edge probes can be switched off, and then neither probe type runs', async () => {
  const { scan, report, requests } = await scanFixture('good-static', { scan: { edgeProbes: false } });
  assert.deepEqual(scan.probes, []);
  assert.equal(scan.soft404.kind, 'disabled');
  assert.equal(scan.policy.edgeProbes, false);
  assert.ok(!requests.some((request) => request.path === '/dsh-geo-missing-page-9f2c7d'));
  assert.equal(report.findings.find((entry) => entry.id === 'disc.ai-crawler-reachability').status, 'skip');
});

test('foreign sitemap URLs are kept so the host rule can see preview leaks', async () => {
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>{{ORIGIN}}/</loc></url>
  <url><loc>https://project.vercel.app/leaked</loc></url>
</urlset>`;
  const { scan } = await scanFixture('good-static', { server: { routes: { '/sitemap.xml': { body: sitemap, type: 'application/xml' } } } });
  assert.deepEqual(scan.sitemap.foreignUrls, ['https://project.vercel.app/leaked']);
});

test('llms.txt Content-Type and a code-fenced heading are judged correctly', async () => {
  const llms = '# Index\n\n## Docs\n\n- [a](https://example.test/a): a\n- [b](https://example.test/b): b\n- [c](https://example.test/c): c\n\n```bash\n# install first\n```\n';
  const result = await scanFixture('good-static', {
    server: { routes: { '/llms.txt': { body: llms, type: 'application/octet-stream' } } },
  });
  const finding = result.report.findings.find((entry) => entry.id === 'manifest.llms-structure');
  assert.equal(result.scan.llms.h1Count, 1, 'a heading inside a fenced code block is not a heading');
  assert.equal(finding.status, 'warn');
  assert.match(finding.evidence, /Content-Type/);
});

test('a challenge page returned to a search crawler is a warning, not a pass', async () => {
  const html = '<!doctype html><html><head><title>edge</title></head><body><h1>edge</h1><p>正文内容。</p></body></html>';
  const result = await scanFixture('bad-spa', {
    server: {
      routes: {
        '/': {
          body: html,
          type: 'text/html; charset=utf-8',
          agents: [
            { match: 'OAI-SearchBot', status: 200, headers: { 'cf-mitigated': 'challenge' }, body: '<html><body>Just a moment...</body></html>' },
          ],
        },
      },
    },
  });
  const probe = result.scan.probes.find((entry) => entry.agent === 'OAI-SearchBot');
  assert.equal(probe.challenge, true);
  assert.equal(probe.blocked, false);
  const finding = result.report.findings.find((entry) => entry.id === 'disc.ai-crawler-reachability');
  assert.equal(finding.status, 'warn');
  assert.match(finding.evidence, /bot challenge page/);
});

test('throttled and redirected probes are graded as inconclusive, never as reachable', async () => {
  const html = '<!doctype html><html><head><title>edge</title></head><body><h1>edge</h1><p>正文内容。</p></body></html>';
  const run = async (match, extra) => {
    const result = await scanFixture('bad-spa', {
      server: {
        routes: {
          '/': {
            body: html,
            type: 'text/html; charset=utf-8',
            agents: [{ match, status: extra.status, headers: extra.headers ?? {}, body: extra.body ?? '' }],
          },
        },
      },
    });
    return result.report.findings.find((entry) => entry.id === 'disc.ai-crawler-reachability');
  };

  // 429 is rate limiting, not proof that the edge blocks the crawler.
  const throttled = await run('OAI-SearchBot', { status: 429, body: 'slow down' });
  assert.equal(throttled.status, 'warn');
  assert.match(throttled.evidence, /rate-limited/);

  // A 503 is usually maintenance; equally inconclusive.
  const unavailable = await run('PerplexityBot', { status: 503, body: 'maintenance' });
  assert.equal(unavailable.status, 'warn');
  assert.match(unavailable.evidence, /rate-limited|temporarily unavailable/);

  // A cross-origin redirect means the crawler is sent away from the site, which
  // is not the same as reaching the entry page.
  const crossOrigin = await run('Applebot', { status: 302, headers: { location: 'https://elsewhere.test/' } });
  assert.equal(crossOrigin.status, 'warn');
  assert.match(crossOrigin.evidence, /No entry page was returned/);
});

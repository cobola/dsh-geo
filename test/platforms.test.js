import assert from 'node:assert/strict';
import test from 'node:test';

import { buildFixPlan, renderAuditMarkdown, summarizeReport } from '../lib/report.js';
import { scanSite } from '../lib/scan.js';
import { scoreScan } from '../lib/score.js';
import { BING_PROFILE } from '../lib/platforms/bing.js';
import { evaluatePlatforms } from '../lib/platforms/index.js';
import { FIXTURE_SCAN_OPTIONS, startFixtureServer } from './fixtures/server.js';

async function audit(name, options = {}) {
  const server = await startFixtureServer(name, options.server);
  try {
    const scan = await scanSite(server.url(options.startPath ?? '/'), { ...FIXTURE_SCAN_OPTIONS, ...options.scan });
    return scoreScan(scan, { now: FIXTURE_SCAN_OPTIONS.now });
  } finally {
    await server.close();
  }
}

test('Baidu profile scores fixtures without changing the Core total', async () => {
  const good = await audit('good-static');
  assert.equal(good.total, 100);
  const baidu = good.platforms.find((platform) => platform.id === 'baidu');
  assert.equal(baidu.total, 100);
  assert.equal(baidu.counts.fail, 0);
  assert.ok(baidu.sources.some((url) => url.includes('ziyuan.baidu.com')));
  assert.match(baidu.limitation, /has not published/, 'profile states what Baidu has not published');

  const spa = await audit('bad-spa');
  assert.equal(spa.total, 35.1, 'Core total is unaffected by platform profiles');
  const spaBaidu = spa.platforms.find((platform) => platform.id === 'baidu');
  assert.ok(spaBaidu.actions.some((action) => action.id === 'baidu.server-rendered-content'));
});

test('Baidu profile detects a Baiduspider block and non-root sitemaps', async () => {
  const blocked = await audit('bad-spa', {
    server: {
      routes: {
        '/robots.txt': { body: 'User-agent: Baiduspider\nDisallow: /\n\nUser-agent: *\nAllow: /\n' },
      },
    },
  });
  const baidu = blocked.platforms.find((platform) => platform.id === 'baidu');
  assert.equal(baidu.findings.find((finding) => finding.id === 'baidu.baiduspider-access').status, 'fail');

  const nested = await audit('bad-spa', {
    server: {
      routes: {
        '/sitemap.xml': {
          type: 'application/xml',
          body: '<?xml version="1.0"?><urlset><url><loc>{{ORIGIN}}/</loc></url></urlset>',
        },
      },
    },
  });
  const nestedBaidu = nested.platforms.find((platform) => platform.id === 'baidu');
  assert.equal(nestedBaidu.findings.find((finding) => finding.id === 'baidu.sitemap-at-root').status, 'pass');
  assert.equal(nestedBaidu.findings.find((finding) => finding.id === 'baidu.server-rendered-content').status, 'fail');
});

test('Baidu robots check ignores comments but flags CJK rule values', async () => {
  const commented = await audit('bad-spa', {
    server: {
      routes: {
        '/robots.txt': { body: '# 中文注释说明\nUser-agent: *\nAllow: /\n' },
      },
    },
  });
  const okFindings = commented.platforms.find((platform) => platform.id === 'baidu');
  assert.equal(okFindings.findings.find((finding) => finding.id === 'baidu.robots-ascii').status, 'pass');

  const cjkRule = await audit('bad-spa', {
    server: {
      routes: {
        '/robots.txt': { body: 'User-agent: *\nDisallow: /关于\n' },
      },
    },
  });
  const flagged = cjkRule.platforms.find((platform) => platform.id === 'baidu');
  assert.equal(flagged.findings.find((finding) => finding.id === 'baidu.robots-ascii').status, 'warn');
});

test('Bing profile scores fixtures without changing the Core total', async () => {
  const good = await audit('good-static');
  assert.equal(good.total, 100);
  const bing = good.platforms.find((platform) => platform.id === 'bing');
  assert.equal(bing.total, 100);
  assert.equal(bing.counts.fail, 0);
  assert.equal(bing.findings.length, BING_PROFILE.rules.length);
  assert.ok(bing.sources.some((url) => url.includes('bing.com')));

  const spa = await audit('bad-spa');
  assert.equal(spa.total, 35.1);
  const spaBing = spa.platforms.find((platform) => platform.id === 'bing');
  assert.equal(spaBing.total, 80);
  assert.ok(spaBing.actions.some((action) => action.id === 'bing.sitemap'));
});

test('Bing profile detects a Bingbot block and page-level directives', async () => {
  const blocked = await audit('bad-spa', {
    server: {
      routes: {
        '/robots.txt': { body: 'User-agent: Bingbot\nDisallow: /\n\nUser-agent: *\nAllow: /\n' },
      },
    },
  });
  const bingBlocked = blocked.platforms[0];
  assert.equal(bingBlocked.findings.find((finding) => finding.id === 'bing.bingbot-access').status, 'fail');
  assert.ok(bingBlocked.total < 75);

  const directives = await audit('bad-spa', {
    server: {
      routes: {
        '/': {
          type: 'text/html; charset=utf-8',
          body: `<!doctype html><html><head><title>Nova App</title>
            <meta name="bingbot" content="noindex">
            <meta name="msvalidate.01" content="ABC123">
            </head><body><div id="app" data-nosnippet>x</div></body></html>`,
        },
      },
    },
  });
  const bingDirectives = directives.platforms[0];
  assert.equal(bingDirectives.findings.find((finding) => finding.id === 'bing.bingbot-directives').status, 'fail');
  assert.equal(bingDirectives.findings.find((finding) => finding.id === 'bing.webmaster-verification').status, 'pass');
  assert.equal(bingDirectives.findings.find((finding) => finding.id === 'bing.snippet-controls').status, 'pass');
});

test('Bing profile reads noarchive/nocache that decide Copilot links', async () => {
  const findingFor = async (head, headers = {}) => {
    const result = await audit('bad-spa', {
      server: {
        routes: {
          '/': {
            type: 'text/html; charset=utf-8',
            headers,
            body: `<!doctype html><html><head><title>Nova App</title>${head}</head><body><p>Readable body copy for the crawler.</p></body></html>`,
          },
        },
      },
    });
    return result.platforms.find((platform) => platform.id === 'bing').findings
      .find((finding) => finding.id === 'bing.copilot-links');
  };

  const noarchive = await findingFor('<meta name="robots" content="noarchive">');
  assert.equal(noarchive.status, 'fail');
  assert.match(noarchive.evidence, /Do not link in Chat and Copilot/);

  const nocache = await findingFor('<meta name="bingbot" content="nocache">');
  assert.equal(nocache.status, 'warn');
  assert.match(nocache.evidence, /URL, snippet and title/);

  // Bing documents that a page carrying both is treated as NOCACHE.
  const both = await findingFor('<meta name="robots" content="noarchive, nocache">');
  assert.equal(both.status, 'warn');

  const googleScoped = await findingFor('', { 'x-robots-tag': 'googlebot: noarchive' });
  assert.equal(googleScoped.status, 'pass', 'a Google-scoped header must not change the Bing verdict');

  const header = await findingFor('', { 'x-robots-tag': 'bingbot: noarchive' });
  assert.equal(header.status, 'fail');
});

test('platform findings appear in reports and fix plans but stay separate', async () => {
  const report = await audit('bad-spa');
  const markdown = renderAuditMarkdown(report, { scan: null, diff: null });
  assert.match(markdown, /Platform adaptation \(reference only, not counted in the Core total\)/);
  assert.match(markdown, /Bing \/ Copilot/);
  assert.match(markdown, /do not represent ranking or citation results on that platform/);

  const plan = buildFixPlan(report, { scan: null, diff: null });
  assert.match(plan.markdown, /## Platform adaptation \(reference only, not counted in the Core total\)/);
  assert.ok(plan.actions.every((action) => !/^(bing|baidu|openai|perplexity)\./.test(action.ruleId)));

  const platforms = evaluatePlatforms({
    scan: { robots: { found: false, unreachable: false }, sitemap: { valid: false, found: false } },
    primary: null,
    pages: [],
    factsPages: [],
  });
  assert.deepEqual(platforms.map((platform) => platform.id), ['bing', 'baidu', 'openai', 'perplexity']);
  assert.equal(platforms[0].id, 'bing');
});

test('Baidu limitation reaches the report and the card payload', async () => {
  const report = await audit('good-static');
  const markdown = renderAuditMarkdown(report, { scan: null, diff: null });
  assert.match(markdown, /Baidu Search: Baidu has not published/, 'limitation is stated next to platform results');
  assert.match(markdown, /do not represent ranking or citation results on that platform/);

  const summary = summarizeReport(report);
  const baidu = summary.platforms.find((platform) => platform.id === 'baidu');
  assert.match(baidu.limitation, /has not published/, 'card payload carries the limitation');
});

test('OpenAI profile separates search access from training access', async () => {
  const good = await audit('good-static');
  const openai = good.platforms.find((platform) => platform.id === 'openai');
  assert.equal(openai.total, 100, 'explicitly declaring both crawlers passes');
  assert.match(openai.limitation, /has not published/, 'states what OpenAI has not published');
  assert.ok(openai.sources.some((url) => url.includes('developers.openai.com')));

  // Training-only block: search stays reachable, which is the common setup.
  const trainingBlocked = await audit('bad-spa', {
    server: {
      routes: {
        '/robots.txt': { body: 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: *\nAllow: /\n' },
      },
    },
  });
  const blocked = trainingBlocked.platforms.find((platform) => platform.id === 'openai');
  assert.equal(blocked.findings.find((f) => f.id === 'openai.searchbot-access').status, 'pass');
  assert.equal(blocked.findings.find((f) => f.id === 'openai.no-accidental-block').status, 'pass');

  // Blocking both removes the site from ChatGPT search entirely.
  const bothBlocked = await audit('bad-spa', {
    server: {
      routes: {
        '/robots.txt': { body: 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: OAI-SearchBot\nDisallow: /\n' },
      },
    },
  });
  const both = bothBlocked.platforms.find((platform) => platform.id === 'openai');
  assert.equal(both.findings.find((f) => f.id === 'openai.searchbot-access').status, 'fail');
  assert.equal(both.findings.find((f) => f.id === 'openai.no-accidental-block').status, 'fail');
});

test('Perplexity profile distinguishes indexing from live fetch', async () => {
  const good = await audit('good-static');
  const perplexity = good.platforms.find((platform) => platform.id === 'perplexity');
  assert.equal(perplexity.total, 100);
  assert.match(perplexity.limitation, /has not published/);

  // Keeping the index while refusing live fetches is a deliberate trade-off.
  const indexOnly = await audit('bad-spa', {
    server: {
      routes: {
        '/robots.txt': { body: 'User-agent: PerplexityBot\nAllow: /\n\nUser-agent: Perplexity-User\nDisallow: /\n\nUser-agent: *\nAllow: /\n' },
      },
    },
  });
  const indexFindings = indexOnly.platforms.find((platform) => platform.id === 'perplexity');
  assert.equal(indexFindings.findings.find((f) => f.id === 'perplexity.bot-access').status, 'pass');
  assert.equal(indexFindings.findings.find((f) => f.id === 'perplexity.user-crawler').status, 'warn');
  assert.equal(indexFindings.findings.find((f) => f.id === 'perplexity.index-vs-fetch').status, 'pass');

  const bothBlocked = await audit('bad-spa', {
    server: { routes: { '/robots.txt': { body: 'User-agent: PerplexityBot\nDisallow: /\n\nUser-agent: Perplexity-User\nDisallow: /\n' } } },
  });
  const blocked = bothBlocked.platforms.find((platform) => platform.id === 'perplexity');
  assert.equal(blocked.findings.find((f) => f.id === 'perplexity.bot-access').status, 'fail');
  assert.equal(blocked.findings.find((f) => f.id === 'perplexity.index-vs-fetch').status, 'fail');
});

test('all four profile limitations reach the report', async () => {
  const report = await audit('good-static');
  const markdown = renderAuditMarkdown(report, { scan: null, diff: null });
  for (const title of ['Baidu Search', 'OpenAI / ChatGPT', 'Perplexity']) {
    assert.ok(markdown.includes(title), `${title} appears in the platform table`);
  }
  assert.match(markdown, /OpenAI has published only crawler identities/, 'OpenAI limitation is stated');
  assert.match(markdown, /Perplexity has published crawler identities/, 'Perplexity limitation is stated');
});

import assert from 'node:assert/strict';
import test from 'node:test';

import { buildFixPlan, renderAuditMarkdown } from '../lib/report.js';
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

test('Bing profile scores fixtures without changing the Core total', async () => {
  const good = await audit('good-static');
  assert.equal(good.total, 100);
  const bing = good.platforms.find((platform) => platform.id === 'bing');
  assert.equal(bing.total, 100);
  assert.equal(bing.counts.fail, 0);
  assert.equal(bing.findings.length, BING_PROFILE.rules.length);
  assert.ok(bing.sources.some((url) => url.includes('bing.com')));

  const spa = await audit('bad-spa');
  assert.equal(spa.total, 30.5);
  const spaBing = spa.platforms.find((platform) => platform.id === 'bing');
  assert.equal(spaBing.total, 75);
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

test('platform findings appear in reports and fix plans but stay separate', async () => {
  const report = await audit('bad-spa');
  const markdown = renderAuditMarkdown(report, { scan: null, diff: null });
  assert.match(markdown, /平台适配（参考，不计入 Core 总分）/);
  assert.match(markdown, /Bing \/ Copilot/);
  assert.match(markdown, /不代表该平台的排名或引用结果/);

  const plan = buildFixPlan(report, { scan: null, diff: null });
  assert.match(plan.markdown, /## 平台适配建议（不计入 Core 总分）/);
  assert.ok(plan.actions.every((action) => !action.ruleId.startsWith('bing.')));

  const platforms = evaluatePlatforms({
    scan: { robots: { found: false, unreachable: false }, sitemap: { valid: false, found: false } },
    primary: null,
    pages: [],
    factsPages: [],
  });
  assert.equal(platforms.length, 1);
  assert.equal(platforms[0].id, 'bing');
});

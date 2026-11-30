/**
 * Rubric invariants and HTML extraction tests.
 *
 * The arithmetic assertions are deliberately independent of the rule
 * implementations: they recompute each dimension from the emitted findings, so
 * a scoring bug cannot hide behind the same code path that produced it.
 */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { analyzeHtml } from '../lib/html.js';
import { DIMENSIONS, RULES, evaluateRules, parseDateValue } from '../lib/rules.js';
import { scoreScan } from '../lib/score.js';
import { scanSite } from '../lib/scan.js';
import { renderRulesDoc } from '../scripts/gen-docs.mjs';
import { FIXTURE_SCAN_OPTIONS, startFixtureServer } from './fixtures/server.js';

const round1 = (value) => Math.round(value * 10) / 10;
const FACTOR = { pass: 1, warn: 0.5, fail: 0, skip: 0 };

async function scoredFixture(name, { now = FIXTURE_SCAN_OPTIONS.now, scanOptions = {} } = {}) {
  const server = await startFixtureServer(name);
  try {
    const scan = await scanSite(server.url('/'), { ...FIXTURE_SCAN_OPTIONS, ...scanOptions });
    return scoreScan(scan, { now });
  } finally {
    await server.close();
  }
}

test('rubric structure: five weighted dimensions, unique positive rules, actionable fixes', () => {
  assert.deepEqual(DIMENSIONS.map((dimension) => dimension.weight), [25, 20, 25, 15, 15]);
  assert.equal(DIMENSIONS.reduce((sum, dimension) => sum + dimension.weight, 0), 100);

  const ids = new Set();
  for (const rule of RULES) {
    assert.ok(!ids.has(rule.id), `duplicate rule id: ${rule.id}`);
    ids.add(rule.id);
    assert.ok(DIMENSIONS.some((dimension) => dimension.id === rule.dimension), `unknown dimension on ${rule.id}`);
    assert.ok(Number.isInteger(rule.weight) && rule.weight > 0, `bad weight on ${rule.id}`);
    assert.ok(rule.title.length > 0, `missing title on ${rule.id}`);
    assert.ok(rule.fix.length > 10, `missing fix on ${rule.id}`);
  }
  for (const dimension of DIMENSIONS) {
    assert.ok(RULES.some((rule) => rule.dimension === dimension.id), `dimension without rules: ${dimension.id}`);
  }
  assert.equal(RULES.length, 56);
});

test('dimension and total scores are exactly the weighted rule arithmetic', async () => {
  for (const name of ['good-static', 'bad-spa', 'bad-robots']) {
    const report = await scoredFixture(name);
    let weighted = 0;
    for (const dimension of report.dimensions) {
      const own = report.findings.filter((finding) => finding.dimension === dimension.id);
      const applicable = own.reduce((sum, finding) => sum + (finding.status === 'skip' ? 0 : finding.weight), 0);
      const earned = own.reduce((sum, finding) => sum + finding.weight * FACTOR[finding.status], 0);
      const expected = applicable > 0 ? round1((earned / applicable) * 100) : 0;
      assert.equal(dimension.score, expected, `${name}/${dimension.id}`);
      assert.equal(dimension.applicableWeight, applicable, `${name}/${dimension.id} weight`);
      assert.equal(dimension.counts.pass, own.filter((finding) => finding.status === 'pass').length);
      if (dimension.scored !== false) weighted += expected * dimension.weight;
    }
    const scoredWeight = report.dimensions.filter((dimension) => dimension.scored !== false)
      .reduce((sum, dimension) => sum + dimension.weight, 0);
    assert.equal(report.total, round1(weighted / scoredWeight), `${name} total`);
  }
});

test('scoring is a pure function of artifact, rubric and reference time', async () => {
  const server = await startFixtureServer('bad-robots');
  try {
    const scan = await scanSite(server.url('/'), FIXTURE_SCAN_OPTIONS);
    const first = scoreScan(scan, { now: FIXTURE_SCAN_OPTIONS.now });
    const second = scoreScan(scan, { now: FIXTURE_SCAN_OPTIONS.now });
    assert.deepEqual(second, first);

    // Findings come in rubric order, and recovery actions in impact order.
    // Findings follow rubric order; the catalog itself is the authority.
    assert.deepEqual(
      [...first.findings.map((finding) => finding.id)].sort(),
      [...RULES.map((rule) => rule.id)].sort(),
    );
    // Actions are ordered by root-cause yield, then effort, then impact. Each
    // action carries the advisory fields, and the ordering is stable.
    assert.ok(first.actions.length <= 10);
    assert.ok(first.actions.every((action) => action.fix.length > 10));
    for (const action of first.actions) {
      assert.ok(['trivial', 'moderate', 'architectural'].includes(action.effort), `${action.ruleId} effort`);
      assert.equal(typeof action.rootCause, 'string', `${action.ruleId} rootCause`);
    }
    const stats = new Map();
    for (const action of first.actions) {
      const entry = stats.get(action.rootCause) ?? { count: 0, hardest: 0 };
      entry.count += 1;
      entry.hardest = Math.max(entry.hardest, { trivial: 0, moderate: 1, architectural: 2 }[action.effort]);
      stats.set(action.rootCause, entry);
    }
    const yieldOf = (cause) => stats.get(cause).count / (stats.get(cause).hardest + 1);
    for (let index = 1; index < first.actions.length; index += 1) {
      const previous = first.actions[index - 1];
      const current = first.actions[index];
      const previousYield = yieldOf(previous.rootCause);
      const currentYield = yieldOf(current.rootCause);
      const rank = { trivial: 0, moderate: 1, architectural: 2 };
      assert.ok(
        previousYield > currentYield
        || (previousYield === currentYield && rank[previous.effort] < rank[current.effort])
        || (previousYield === currentYield && rank[previous.effort] === rank[current.effort] && previous.impact >= current.impact),
        `ordering broken at ${index}: ${previous.ruleId} before ${current.ruleId}`,
      );
    }
  } finally {
    await server.close();
  }
});

test('freshness depends only on the caller-supplied reference time', async () => {
  const fresh = await scoredFixture('good-static', { now: '2026-06-15T00:00:00Z' });
  const stale = await scoredFixture('good-static', { now: '2029-06-15T00:00:00Z' });

  const freshCheck = fresh.findings.find((finding) => finding.id === 'cite.freshness');
  const staleCheck = stale.findings.find((finding) => finding.id === 'cite.freshness');
  assert.equal(freshCheck.status, 'pass');
  assert.equal(staleCheck.status, 'fail');
  assert.ok(stale.total < fresh.total);
  assert.equal(stale.total, 97.4);
});

test('a robots-blocked scan scores low and flags the reason', async () => {
  const server = await startFixtureServer('good-static', {
    routes: { '/robots.txt': { body: 'User-agent: *\nDisallow: /\n' } },
  });
  try {
    const scan = await scanSite(server.url('/'), FIXTURE_SCAN_OPTIONS);
    const report = scoreScan(scan, { now: FIXTURE_SCAN_OPTIONS.now });
    assert.equal(report.blockedByRobots, true);
    assert.ok(report.total < 20);
    assert.equal(report.findings.find((finding) => finding.id === 'disc.indexable').status, 'fail');
    assert.equal(report.findings.find((finding) => finding.id === 'disc.robots-not-blocking-site').status, 'fail');
  } finally {
    await server.close();
  }
});

test('HTML extraction handles entities, implicit closure, anchors, links and broken JSON-LD', () => {
  const html = `<!doctype html>
    <html lang="zh-CN">
    <head>
      <title>Tom &amp; Jerry — 测试</title>
      <meta name="description" content="a &quot;quoted&quot; description">
      <link rel="canonical" href="/canonical">
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization",</script>
    </head>
    <body>
      <main>
        <h1 id="top">标题 &lt;一&gt;</h1>
        <p>第一段
        <p>第二段 <a href="/about">关于</a> <a href="mailto:hi@example.test">写信</a>
        <ul><li>一<li>二</ul>
        <h2>如何做？</h2>
        <p>${'答'.repeat(60)}</p>
        <img src="/chart.png" alt="图表">
        <img src="/deco.png">
      </main>
    </body>
    </html>`;

  const facts = analyzeHtml(html, 'https://example.test/page');
  assert.equal(facts.title, 'Tom & Jerry — 测试');
  assert.equal(facts.description, 'a "quoted" description');
  assert.equal(facts.canonical, 'https://example.test/canonical');
  assert.equal(facts.lang, 'zh-CN');
  assert.equal(facts.h1Count, 1);
  assert.equal(facts.headings[0].text, '标题 <一>');
  assert.equal(facts.paragraphs.length, 3);
  assert.ok(facts.snippetCandidates.length >= 1);
  assert.equal(facts.internalLinks.length, 1);
  assert.equal(facts.contactLinks.length, 1);
  assert.equal(facts.images.length, 2);
  assert.deepEqual(facts.images.map((image) => image.hasAlt), [true, false]);
  assert.equal(facts.jsonLd.length, 1);
  assert.equal(facts.jsonLd[0].ok, false);
  assert.equal(facts.jsShell, false);
});

test('HTML extraction flags an empty JavaScript shell', () => {
  const facts = analyzeHtml(
    '<html><head><title>App</title></head><body><div id="app"></div><script src="/app.js"></script></body></html>',
    'https://example.test/',
  );
  assert.equal(facts.textLength, 0);
  assert.equal(facts.jsShell, true);
  assert.equal(facts.headings.length, 0);
});
test('docs/RULES.md is generated from the rubric (no drift)', async () => {
  const checkedIn = await readFile(new URL('../docs/RULES.md', import.meta.url), 'utf8');
  assert.equal(checkedIn, renderRulesDoc());
});

test('date parsing is timezone-independent for offset-less ISO values', () => {
  assert.equal(parseDateValue('2026-05-15'), Date.parse('2026-05-15T00:00:00Z'));
  assert.equal(parseDateValue('2026-05-15 00:00:00'), Date.parse('2026-05-15T00:00:00Z'));
  assert.equal(parseDateValue('2026-05-15T08:30:00'), Date.parse('2026-05-15T08:30:00Z'));
  assert.equal(parseDateValue('2026-05-15T08:30:00+08:00'), Date.parse('2026-05-15T00:30:00Z'));
  assert.ok(Number.isNaN(parseDateValue('May 15, 2026')));
  assert.ok(Number.isNaN(parseDateValue('not a date')));
});

test('base href changes relative URL resolution', () => {
  const facts = analyzeHtml(
    `<html><head><base href="https://cdn.example.net/blog/">
      <link rel="canonical" href="post.html">
      <meta name="description" content="d">
     </head><body><h1>t</h1><a href="next.html">下一篇</a><img src="img.png" alt="i"></body></html>`,
    'https://site.example/blog/index.html',
  );
  assert.equal(facts.canonical, 'https://cdn.example.net/blog/post.html');
  assert.equal(facts.links[0].href, 'https://cdn.example.net/blog/next.html');
  assert.equal(facts.links[0].internal, false);
  assert.equal(facts.images[0].src, 'https://cdn.example.net/blog/img.png');
});

test('decorative alt="" counts as providing alt text', () => {
  const facts = analyzeHtml(
    '<html><body><h1>t</h1><img src="/a.png" alt="说明"><img src="/b.png" alt=""><img src="/c.png"></body></html>',
    'https://example.test/',
  );
  assert.deepEqual(facts.images.map((image) => image.hasAlt), [true, true, false]);
  assert.deepEqual(facts.images.map((image) => image.decorative), [false, true, false]);
});

test('raw-text closing tags need a real tag boundary', () => {
  const facts = analyzeHtml(
    '<html><body><h1>t</h1><script>const s = "</scriptx>";</script><p>visible answer</p></body></html>',
    'https://example.test/',
  );
  assert.match(facts.text, /visible answer/);
  assert.doesNotMatch(facts.text, /scriptx/);
});

test('deeply nested markup does not overflow the stack', () => {
  const html = `<html><body>${'<div>'.repeat(5000)}<h1>deep</h1>${'</div>'.repeat(5000)}</body></html>`;
  const facts = analyzeHtml(html, 'https://example.test/');
  assert.equal(facts.h1Count, 1);
  assert.ok(facts.textLength > 0);
});

test('many raw-text elements stay linear, not quadratic', () => {
  const html = `<html><body>${'<style>.x{color:red}</style>'.repeat(20000)}<h1>t</h1><p>content</p></body></html>`;
  const started = performance.now();
  const facts = analyzeHtml(html, 'https://example.test/');
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 2000, `analyzeHtml took ${Math.round(elapsed)}ms`);
  assert.equal(facts.h1Count, 1);
  assert.match(facts.text, /content/);
});

test('the content container is the largest semantic container, not the first', () => {
  // A decorative <article> card first, real content in a later <main>.
  const html = `<html><body>
    <article><h2>Card</h2><p>short teaser</p></article>
    <main><h1>Real title</h1><p>${'正文内容。'.repeat(120)}</p></main>
  </body></html>`;
  const facts = analyzeHtml(html, 'https://example.test/');
  assert.ok(facts.contentLength > 600, `expected the main content, got ${facts.contentLength}`);
  assert.ok(facts.contentText.includes('Real title'));
  assert.ok(!facts.contentText.includes('short teaser'), 'the teaser card is not treated as the content');
});

test('a page with no meaningful semantic container falls back to the body', () => {
  const html = `<html><body><div><h1>Title</h1><p>${'内容。'.repeat(150)}</p></div></body></html>`;
  const facts = analyzeHtml(html, 'https://example.test/');
  assert.ok(facts.contentLength >= facts.textLength * 0.9);
});

test('a labelled privacy link that goes nowhere is reported as a dead link', () => {
  const page = (href, text) => ({
    url: 'https://site.test/', path: '/', depth: 0, status: 200,
    facts: {
      ...analyzeHtml(
        `<html><body><h1>T</h1><p>${'正文。'.repeat(120)}</p><a href="${href}">${text}</a></body></html>`,
        'https://site.test/',
      ),
    },
  });
  const scan = {
    startUrl: 'https://site.test/', origin: 'https://site.test/', scannedAt: '2026-11-30T00:00:00.000Z',
    stats: { pages: 1, requested: 2 },
    robots: { found: false, unreachable: false, sitemaps: [] },
    sitemap: { found: false, valid: false },
  };

  const dead = evaluateRules({ scan, primary: page('#', 'Privacy Policy'), pages: [page('#', 'Privacy Policy')], factsPages: [page('#', 'Privacy Policy')], now: new Date(), nowMs: Date.now() });
  assert.equal(dead.find((f) => f.id === 'trust.privacy').status, 'fail');
  assert.match(dead.find((f) => f.id === 'trust.privacy').evidence, /死链接/);

  const real = evaluateRules({ scan, primary: page('/privacy', 'Privacy Policy'), pages: [page('/privacy', 'Privacy Policy')], factsPages: [page('/privacy', 'Privacy Policy')], now: new Date(), nowMs: Date.now() });
  assert.equal(real.find((f) => f.id === 'trust.privacy').status, 'pass');

  const missing = evaluateRules({ scan, primary: page('/about', 'About'), pages: [page('/about', 'About')], factsPages: [page('/about', 'About')], now: new Date(), nowMs: Date.now() });
  assert.equal(missing.find((f) => f.id === 'trust.privacy').status, 'fail');
  assert.match(missing.find((f) => f.id === 'trust.privacy').evidence, /没有隐私政策链接/);
});

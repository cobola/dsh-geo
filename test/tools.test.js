import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { Config, apply } from '../index.js';
import { FIXTURE_SCAN_OPTIONS, startFixtureServer } from './fixtures/server.js';

const NOW = '2026-06-15T00:00:00.000Z';

const BASE_CONFIG = {
  maxPages: 6,
  respectRobots: true,
  rateLimitMs: 0,
  timeoutMs: 10_000,
  maxBytes: 1_500_000,
  reportDir: '.dsh-geo',
  permitPrivateTargets: true,
};

async function tempWorkspace() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'dsh-geo-tools-'));
}

function register(config = BASE_CONFIG) {
  const tools = new Map();
  const ctx = {
    tools: {
      register(definition) {
        tools.set(definition.name, definition);
        return () => tools.delete(definition.name);
      },
    },
    workingDirectory: { ensure: async () => register.cwd },
  };
  apply(ctx, config);
  return tools;
}

function execContext(signal = new AbortController().signal) {
  return { agent: {}, signal };
}

test('apply registers both tools with model-facing schemas', () => {
  const tools = register();
  assert.deepEqual([...tools.keys()], ['geo_scan', 'geo_fix_plan']);
  const scan = tools.get('geo_scan');
  assert.equal(scan.parameters.type, 'object');
  assert.equal(scan.parameters.required, undefined, 'url is optional so "my site" needs no URL');
  assert.equal(scan.parameters.properties.url.type, 'string');
  assert.equal(typeof scan.output.render, 'function');
  assert.equal(scan.output.schema.type, 'object');
  assert.ok(scan.timeoutMs > 0);
  const plan = tools.get('geo_fix_plan');
  assert.equal(plan.parameters.properties.report_path.type, 'string');
});

test('Config exposes volatile defaults and rejects invalid values', () => {
  const resolved = Config({});
  assert.equal(resolved.maxPages.get(), 6);
  assert.equal(resolved.respectRobots.get(), true);
  assert.equal(resolved.rateLimitMs.get(), 250);
  assert.equal(resolved.timeoutMs.get(), 10_000);
  assert.equal(resolved.maxBytes.get(), 1_500_000);
  assert.equal(resolved.reportDir.get(), '.dsh-geo');
  assert.equal(resolved.permitPrivateTargets.get(), false);
  assert.throws(() => Config({ maxPages: 0 }));
  assert.throws(() => Config({ reportDir: 42 }));
});

test('geo_scan audits, persists inside .dsh-geo and returns a bounded summary', async () => {
  const cwd = await tempWorkspace();
  register.cwd = cwd;
  const tools = register();
  const server = await startFixtureServer('bad-robots', { protocol: 'http' });
  try {
    const result = await tools.get('geo_scan').execute(
      { url: server.url('/'), now: NOW, allow_private: true },
      execContext(),
    );
    assert.equal(result.url, server.url('/'));
    assert.equal(result.pages, 5);
    assert.equal(result.total, 74.2);
    assert.equal(result.grade, 'B');
    assert.equal(result.counts.fail > 0, true);
    assert.equal(result.dimensions.length, 5);
    assert.ok(result.topActions.length <= 5);
    assert.equal(result.paths.latest, '.dsh-geo/latest.json');
    assert.equal(result.paths.report, '.dsh-geo/report.md');
    assert.ok(result.paths.history.startsWith('.dsh-geo/history/'));

    const latest = JSON.parse(await fs.readFile(path.join(cwd, '.dsh-geo/latest.json'), 'utf8'));
    assert.equal(latest.score.total, 74.2);
    assert.equal(latest.scan.stats.pages, 5);
    const report = await fs.readFile(path.join(cwd, '.dsh-geo/report.md'), 'utf8');
    assert.match(report, /# GEO audit report/);

    const render = tools.get('geo_scan').output.render({}, result);
    assert.equal(render[0].type, 'text');
    assert.match(render[0].text, /GEO score: 74\.2\/100/);
    assert.match(render[0].text, /\.dsh-geo\/latest\.json/);
    // The reader must be able to tell a site change from a tool change: the
    // ruler is printed, and every fix carries the gap it closes.
    assert.match(render[0].text, /rubric geo-rubric@\d+ · ordering sort@\d+/);
    assert.match(render[0].text, /Top priorities \(largest score gain first/);
    assert.match(render[0].text, /\+\d+(\.\d+)? pts/);

    const second = await tools.get('geo_scan').execute(
      { url: server.url('/'), now: NOW, allow_private: true },
      execContext(),
    );
    assert.equal(second.total, result.total);
    assert.equal(second.comparison.totalDelta, 0);
    assert.equal(second.comparison.before, 74.2);
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('geo_scan does not write when save is false', async () => {
  const cwd = await tempWorkspace();
  register.cwd = cwd;
  const tools = register();
  const server = await startFixtureServer('bad-spa', { protocol: 'http' });
  try {
    const result = await tools.get('geo_scan').execute(
      { url: server.url('/'), now: NOW, allow_private: true, save: false },
      execContext(),
    );
    assert.deepEqual(result.paths, {});
    await assert.rejects(fs.access(path.join(cwd, '.dsh-geo')), /ENOENT/);
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('geo_scan refuses private targets unless the setting is enabled', async () => {
  const cwd = await tempWorkspace();
  register.cwd = cwd;
  const tools = register({ ...BASE_CONFIG, permitPrivateTargets: false });
  await assert.rejects(
    tools.get('geo_scan').execute({ url: 'http://127.0.0.1:9/', allow_private: true }, execContext()),
    /permitPrivateTargets/,
  );
  await fs.rm(cwd, { recursive: true, force: true });
});

test('geo_scan validates arguments and forwards cancellation', async () => {
  const cwd = await tempWorkspace();
  register.cwd = cwd;
  const tools = register();
  const scan = tools.get('geo_scan');
  try {
    // No url and no workspace site means this project publishes nothing.
    await assert.rejects(scan.execute({}, execContext()), /does not publish a website/);
    await assert.rejects(scan.execute({ url: 'ftp://example.test/' }, execContext()), /http or https/);
    await assert.rejects(scan.execute({ url: 'https://example.test/', max_pages: 0 }, execContext()), /max_pages/);
    await assert.rejects(scan.execute({ url: 'https://example.test/', now: 'yesterday' }, execContext()), /ISO-8601/);

    const controller = new AbortController();
    controller.abort(new Error('stop now'));
    await assert.rejects(scan.execute({ url: 'https://example.test/' }, execContext(controller.signal)), /stop now/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('geo_fix_plan requires a saved audit and writes markdown plus JSON', async () => {
  const cwd = await tempWorkspace();
  register.cwd = cwd;
  const tools = register();
  const plan = tools.get('geo_fix_plan');
  try {
    await assert.rejects(plan.execute({}, execContext()), /Run geo_scan first/);

    const server = await startFixtureServer('bad-robots', { protocol: 'http' });
    try {
      await tools.get('geo_scan').execute(
        { url: server.url('/'), now: NOW, allow_private: true },
        execContext(),
      );
    } finally {
      await server.close();
    }

    const result = await plan.execute({}, execContext());
    assert.equal(result.total, 74.2);
    assert.ok(result.actionCount > 0);
    assert.equal(result.planPath, '.dsh-geo/fix-plan.md');
    const markdown = await fs.readFile(path.join(cwd, '.dsh-geo/fix-plan.md'), 'utf8');
    assert.match(markdown, /# GEO repair list/);
    assert.match(markdown, /## Repair order/);
    const json = JSON.parse(await fs.readFile(path.join(cwd, '.dsh-geo/fix-plan.json'), 'utf8'));
    assert.equal(json.actionCount, result.actionCount);

    await assert.rejects(plan.execute({ report_path: '../outside.json' }, execContext()), /inside the workspace/);
    const render = plan.output.render({}, result);
    assert.match(render[0].text, /GEO fix plan/);
    assert.match(render[0].text, /ordering sort@\d+/);
    assert.match(render[0].text, /\+\d+(\.\d+)? pts/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('reportDir may name a subdirectory inside .dsh-geo only', async () => {
  const cwd = await tempWorkspace();
  register.cwd = cwd;
  const tools = register({ ...BASE_CONFIG, reportDir: '.dsh-geo/audits' });
  const server = await startFixtureServer('bad-spa', { protocol: 'http' });
  try {
    const result = await tools.get('geo_scan').execute(
      { url: server.url('/'), now: NOW, allow_private: true },
      execContext(),
    );
    assert.equal(result.paths.latest, '.dsh-geo/audits/latest.json');
    const latest = JSON.parse(await fs.readFile(path.join(cwd, '.dsh-geo/audits/latest.json'), 'utf8'));
    assert.equal(latest.score.total, result.total);
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});
test('tool output carries a bounded presentation payload for the chat card', async () => {
  const tools = register();
  const scan = tools.get('geo_scan');
  assert.equal(typeof scan.output.presentationMeta, 'function');

  const value = {
    url: 'https://journal123.com/',
    total: 71.9,
    grade: 'B',
    gradeLabel: 'Usable',
    pages: 6,
    counts: { pass: 27, warn: 8, fail: 7, skip: 3 },
    blockedByRobots: false,
    dimensions: [{ title: 'Discoverability', score: 94.2, weight: 25 }],
    platforms: [{ title: 'Bing / Copilot', total: 100 }],
    topActions: Array.from({ length: 6 }, (_, index) => ({
      ruleId: `r${index}`, dimensionTitle: 'Citability', title: `t${index}`, evidence: 'e', fix: 'f',
    })),
    comparison: { before: 69.9, after: 71.9, totalDelta: 2 },
    paths: { report: '.dsh-geo/report.md', latest: '.dsh-geo/latest.json' },
  };
  const meta = scan.output.presentationMeta({}, value);
  assert.equal(meta.kind, 'geo-scan');
  assert.equal(meta.total, 71.9);
  assert.equal(meta.actions.length, 3, 'card payload is bounded');
  assert.equal(meta.dimensions.length, 1);
  assert.equal(meta.comparison.totalDelta, 2);

  const plan = tools.get('geo_fix_plan');
  const planMeta = plan.output.presentationMeta({}, {
    url: 'https://journal123.com/', total: 71.9, grade: 'B', actionCount: 17,
    topActions: [], comparison: null, planPath: '.dsh-geo/fix-plan.md', jsonPath: '.dsh-geo/fix-plan.json',
  });
  assert.equal(planMeta.kind, 'geo-fix-plan');
  assert.equal(planMeta.actionCount, 17);
  assert.equal(planMeta.planPath, '.dsh-geo/fix-plan.md');
});

test('geo_scan resolves "my site" from the workspace and reports the source', async () => {
  const server = await startFixtureServer('good-static');
  const cwd = await tempWorkspace();
  register.cwd = cwd;
  await fs.mkdir(path.join(cwd, '.dsh-geo'), { recursive: true });
  await fs.writeFile(
    path.join(cwd, '.dsh-geo', 'site.json'),
    JSON.stringify({ url: server.url('/') }),
    'utf8',
  );

  const tools = register();
  try {
    const result = await tools.get('geo_scan').execute({ now: NOW }, execContext());
    assert.equal(result.url, server.url('/'));
    assert.equal(result.siteSource, '.dsh-geo/site.json', 'the source is disclosed');
    assert.ok(result.total > 0);
    // The persisted report names the same site, so a later fix plan matches.
    const latest = JSON.parse(await fs.readFile(path.join(cwd, '.dsh-geo', 'latest.json'), 'utf8'));
    assert.equal(latest.score.startUrl, server.url('/'));
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('an explicit url still wins over the workspace site', async () => {
  const server = await startFixtureServer('good-static');
  const cwd = await tempWorkspace();
  register.cwd = cwd;
  await fs.mkdir(path.join(cwd, '.dsh-geo'), { recursive: true });
  await fs.writeFile(
    path.join(cwd, '.dsh-geo', 'site.json'),
    JSON.stringify({ url: 'https://declared.test/' }),
    'utf8',
  );

  const tools = register();
  try {
    const result = await tools.get('geo_scan').execute({ url: server.url('/'), now: NOW, save: false }, execContext());
    assert.equal(result.url, server.url('/'));
    assert.equal(result.siteSource, undefined, 'no source note when the URL came from the caller');
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('tool descriptions match both languages and tell the model to follow the user', () => {
  const tools = register();
  const scan = tools.get('geo_scan');
  // The catalogue line has to say which languages the tool answers.
  assert.match(scan.description, /Matches requests in any language/, 'any-language trigger note');
  // Trigger examples are English phrases now, and must still be present.
  assert.match(scan.description, /what is my site.s GEO score/, 'first English trigger example');
  assert.match(scan.description, /how does my site score/, 'later English trigger example');
  assert.match(scan.description, /Reply in the same language/, 'reply language follows the user');
  // The stale counts and old settings name must not come back.
  assert.doesNotMatch(scan.description, /45 auditable|45 checks/);
  assert.doesNotMatch(scan.description, /Website visibility audit/);
});

test('AI crawler policy is judged by purpose, not by a single "blocks AI" label', async () => {
  // Blocking only training crawlers must not read as a visibility defect.
  const server = await startFixtureServer('bad-spa', {
    routes: {
      '/robots.txt': {
        body: [
          'User-agent: GPTBot', 'Disallow: /', '',
          'User-agent: ClaudeBot', 'Disallow: /', '',
          'User-agent: Google-Extended', 'Disallow: /', '',
          'User-agent: OAI-SearchBot', 'Allow: /', '',
          'User-agent: PerplexityBot', 'Allow: /', '',
          'User-agent: *', 'Allow: /', '',
        ].join('\n'),
      },
    },
  });
  const cwd = await tempWorkspace();
  register.cwd = cwd;
  const tools = register();
  try {
    const scan = await import('../lib/scan.js');
    const score = await import('../lib/score.js');
    const artifact = await scan.scanSite(server.url('/'), { ...FIXTURE_SCAN_OPTIONS, now: new Date(NOW) });
    const report = score.scoreScan(artifact, { now: new Date(NOW) });
    const finding = report.findings.find((entry) => entry.id === 'disc.ai-crawler-policy');
    assert.equal(finding.status, 'pass', 'training-only block keeps search visibility');
    assert.match(finding.evidence, /training crawlers/);
    assert.match(finding.evidence, /search crawlers/);

    // Blocking every search crawler is the case that removes AI visibility.
    // Blocking only some yields `warn`, which the first half already covers.
    const blocked = await startFixtureServer('bad-spa', {
      routes: {
        '/robots.txt': {
          // Every search crawler blocked: this is what removes AI visibility.
          // The three vendors' search indexes are OAI-SearchBot, Claude-SearchBot
          // and PerplexityBot; user-triggered fetchers are not part of the gate.
          body: [
            'User-agent: OAI-SearchBot', 'Disallow: /', '',
            'User-agent: Claude-SearchBot', 'Disallow: /', '',
            'User-agent: PerplexityBot', 'Disallow: /', '',
            'User-agent: Applebot', 'Disallow: /', '',
            'User-agent: Chatgpt-User', 'Disallow: /', '',
            'User-agent: Perplexity-User', 'Disallow: /', '',
            'User-agent: *', 'Allow: /', '',
          ].join('\n'),
        },
      },
    });
    try {
      const artifact2 = await scan.scanSite(blocked.url('/'), { ...FIXTURE_SCAN_OPTIONS, now: new Date(NOW) });
      const report2 = score.scoreScan(artifact2, { now: new Date(NOW) });
      const finding2 = report2.findings.find((entry) => entry.id === 'disc.ai-crawler-policy');
      assert.equal(finding2.status, 'fail');
      assert.match(finding2.evidence, /All AI search crawlers are blocked/);
      // Fetchers are reported, not scored: Perplexity-User ignores robots.txt,
      // so blocking it says nothing about search visibility.
      assert.match(finding2.evidence, /user-triggered fetchers/);
    } finally {
      await blocked.close();
    }

    // Blocking only user-triggered fetchers must stay a pass: none of them
    // decides what the search index contains.
    const fetchers = await startFixtureServer('bad-spa', {
      routes: {
        '/robots.txt': {
          body: [
            'User-agent: ChatGPT-User', 'Disallow: /', '',
            'User-agent: Perplexity-User', 'Disallow: /', '',
            'User-agent: Claude-User', 'Disallow: /', '',
            'User-agent: *', 'Allow: /', '',
          ].join('\n'),
        },
      },
    });
    try {
      const artifact3 = await scan.scanSite(fetchers.url('/'), { ...FIXTURE_SCAN_OPTIONS, now: new Date(NOW) });
      const report3 = score.scoreScan(artifact3, { now: new Date(NOW) });
      const finding3 = report3.findings.find((entry) => entry.id === 'disc.ai-crawler-policy');
      // A blanket `*` Disallow blocks every crawler the site does not name, even
      // when one search crawler is explicitly allowed. This used to read as a
      // pass because "unmentioned" was treated as "reachable".
      const starBlocked = await startFixtureServer('bad-spa', {
        routes: {
          '/robots.txt': {
            body: ['User-agent: *', 'Disallow: /', '', 'User-agent: OAI-SearchBot', 'Allow: /', ''].join('\n'),
          },
        },
      });
      try {
        const artifact4 = await scan.scanSite(starBlocked.url('/'), { ...FIXTURE_SCAN_OPTIONS, now: new Date(NOW) });
        const report4 = score.scoreScan(artifact4, { now: new Date(NOW) });
        const finding4 = report4.findings.find((entry) => entry.id === 'disc.ai-crawler-policy');
        assert.equal(finding4.status, 'warn');
        assert.match(finding4.evidence, /Search crawlers partially blocked/);
        assert.match(finding4.evidence, /claude-searchbot/);
        assert.match(finding4.evidence, /applebot/);
      } finally {
        await starBlocked.close();
      }

      assert.equal(finding3.status, 'pass');
      assert.match(finding3.evidence, /user-triggered fetchers/);
      // Vendor behavior differs per agent and the evidence must say which is which.
      assert.match(finding3.evidence, /claude-user \(Follows robots\.txt/);
      assert.match(finding3.evidence, /perplexity-user \(The vendor says it usually ignores robots\.txt/);
    } finally {
      await fetchers.close();
    }
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

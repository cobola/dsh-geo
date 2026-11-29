import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { Config, apply } from '../index.js';
import { startFixtureServer } from './fixtures/server.js';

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
  assert.deepEqual(scan.parameters.required, ['url']);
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
    assert.equal(result.total, 74.4);
    assert.equal(result.grade, 'B');
    assert.equal(result.counts.fail > 0, true);
    assert.equal(result.dimensions.length, 5);
    assert.ok(result.topActions.length <= 5);
    assert.equal(result.paths.latest, '.dsh-geo/latest.json');
    assert.equal(result.paths.report, '.dsh-geo/report.md');
    assert.ok(result.paths.history.startsWith('.dsh-geo/history/'));

    const latest = JSON.parse(await fs.readFile(path.join(cwd, '.dsh-geo/latest.json'), 'utf8'));
    assert.equal(latest.score.total, 74.4);
    assert.equal(latest.scan.stats.pages, 5);
    const report = await fs.readFile(path.join(cwd, '.dsh-geo/report.md'), 'utf8');
    assert.match(report, /GEO 体检报告/);

    const render = tools.get('geo_scan').output.render({}, result);
    assert.equal(render[0].type, 'text');
    assert.match(render[0].text, /GEO score: 74\.4\/100/);
    assert.match(render[0].text, /\.dsh-geo\/latest\.json/);

    const second = await tools.get('geo_scan').execute(
      { url: server.url('/'), now: NOW, allow_private: true },
      execContext(),
    );
    assert.equal(second.total, result.total);
    assert.equal(second.comparison.totalDelta, 0);
    assert.equal(second.comparison.before, 74.4);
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
    await assert.rejects(scan.execute({}, execContext()), /url must be an absolute/);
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
    assert.equal(result.total, 74.4);
    assert.ok(result.actionCount > 0);
    assert.equal(result.planPath, '.dsh-geo/fix-plan.md');
    const markdown = await fs.readFile(path.join(cwd, '.dsh-geo/fix-plan.md'), 'utf8');
    assert.match(markdown, /# GEO 修复清单/);
    assert.match(markdown, /## 修复顺序/);
    const json = JSON.parse(await fs.readFile(path.join(cwd, '.dsh-geo/fix-plan.json'), 'utf8'));
    assert.equal(json.actionCount, result.actionCount);

    await assert.rejects(plan.execute({ report_path: '../outside.json' }, execContext()), /inside the workspace/);
    const render = plan.output.render({}, result);
    assert.match(render[0].text, /GEO fix plan/);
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
    gradeLabel: '可用',
    pages: 6,
    counts: { pass: 27, warn: 8, fail: 7, skip: 3 },
    blockedByRobots: false,
    dimensions: [{ title: '可发现性', score: 94.2, weight: 25 }],
    platforms: [{ title: 'Bing / Copilot', total: 100 }],
    topActions: Array.from({ length: 6 }, (_, index) => ({
      ruleId: `r${index}`, dimensionTitle: '可引用性', title: `t${index}`, evidence: 'e', fix: 'f',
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

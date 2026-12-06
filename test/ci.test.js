import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import { renderCiSummary, runCi } from '../lib/ci.js';
import { FIXTURE_SCAN_OPTIONS, startFixtureServer } from './fixtures/server.js';

const exec = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin', 'dsh-geo.js');

async function workspace() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'dsh-geo-ci-'));
}

test('runCi audits, writes reports and passes with no gate configured', async () => {
  const cwd = await workspace();
  const server = await startFixtureServer('bad-robots', { protocol: 'http' });
  try {
    const result = await runCi({
      cwd,
      url: server.url('/'),
      scanOptions: { ...FIXTURE_SCAN_OPTIONS },
      summaryFile: 'geo-summary.md',
      jsonFile: 'geo-report/audit.json',
    });
    assert.equal(result.exitCode, 0);
    assert.equal(result.total, 74.2);
    assert.equal(result.baselineStatus, 'missing');
    assert.equal(result.diff, null);
    assert.match(result.summary, /Readiness signal only/);

    const summary = await fs.readFile(path.join(cwd, 'geo-summary.md'), 'utf8');
    assert.match(summary, /## dsh-geo audit/);
    assert.match(summary, /Platform profile/);
    assert.match(summary, /No baseline file supplied/);

    const audit = JSON.parse(await fs.readFile(path.join(cwd, 'geo-report/audit.json'), 'utf8'));
    assert.equal(audit.score.total, 74.2);
    assert.equal(audit.scan.stats.pages, 5);
    assert.ok(audit.plan.actions.length > 0);
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('a written baseline enables comparison on the next run', async () => {
  const cwd = await workspace();
  const server = await startFixtureServer('bad-robots', { protocol: 'http' });
  try {
    await runCi({
      cwd,
      url: server.url('/'),
      scanOptions: { ...FIXTURE_SCAN_OPTIONS },
      baselineOut: 'geo-baseline.json',
    });
    await fs.access(path.join(cwd, 'geo-baseline.json'));

    const second = await runCi({
      cwd,
      url: server.url('/'),
      scanOptions: { ...FIXTURE_SCAN_OPTIONS },
      baseline: 'geo-baseline.json',
      failOnRegression: true,
    });
    assert.equal(second.baselineStatus, 'used');
    assert.equal(second.exitCode, 0);
    assert.equal(second.diff.total.delta, 0);
    assert.equal(second.diff.counts.regressed, 0);
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('baseline never overwrites a reviewed file and is ignored for another site', async () => {
  const cwd = await workspace();
  const server = await startFixtureServer('bad-robots', { protocol: 'http' });
  try {
    const reviewed = { url: 'https://example.test/', score: { total: 90, startUrl: 'https://example.test/', findings: [], dimensions: [] } };
    await fs.writeFile(path.join(cwd, 'geo-baseline.json'), `${JSON.stringify(reviewed)}\n`);

    const result = await runCi({
      cwd,
      url: server.url('/'),
      scanOptions: { ...FIXTURE_SCAN_OPTIONS },
      baseline: 'geo-baseline.json',
      baselineOut: 'geo-baseline.json',
    });
    assert.equal(result.baselineStatus, 'different-site');
    assert.equal(result.diff, null);
    const untouched = JSON.parse(await fs.readFile(path.join(cwd, 'geo-baseline.json'), 'utf8'));
    assert.equal(untouched.score.total, 90, 'a reviewed baseline is not overwritten');
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('quality gates set exit code 3 with reasons', async () => {
  const cwd = await workspace();
  const server = await startFixtureServer('bad-robots', { protocol: 'http' });
  try {
    const under = await runCi({
      cwd,
      url: server.url('/'),
      scanOptions: { ...FIXTURE_SCAN_OPTIONS },
      failUnder: 99,
    });
    assert.equal(under.exitCode, 3);
    assert.equal(under.reasons.length, 1);
    assert.match(under.reasons[0], /below --fail-under 99/);

    const dropped = await runCi({
      cwd,
      url: server.url('/'),
      scanOptions: { ...FIXTURE_SCAN_OPTIONS },
      baseline: 'missing-baseline.json',
      failOnRegression: true,
      failUnder: 99,
    });
    assert.equal(dropped.exitCode, 3, 'threshold applies even without a baseline');
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('renderCiSummary states the readiness boundary and platform scores', () => {
  const summary = renderCiSummary({
    url: 'https://example.test/',
    total: 71.9,
    grade: 'B',
    pages: 6,
    counts: { pass: 27, warn: 8, fail: 7, skip: 3 },
    dimensions: [{ title: 'Discoverability', score: 94.2, weight: 25 }],
    platforms: [
      { title: 'Bing / Copilot', total: 100 },
      { title: 'Baidu Search', total: 85.7, limitation: 'Baidu has not published its AI citation criteria.' },
    ],
    diff: { previous: { scannedAt: '2026-06-15T00:00:00.000Z' }, total: { before: 69.9, after: 71.9, delta: 2 }, counts: { fixed: 1, regressed: 0, stillFailing: 7 }, fixed: [{ ruleId: 'cite.summary' }], regressed: [] },
    baselineStatus: 'used',
    actions: [],
  });
  assert.match(summary, /\| Discoverability \| 94\.2 \| 25 \|/);
  assert.match(summary, /69\.9 → 71\.9 \(\+2\)/);
  assert.match(summary, /Baidu has not published its AI citation criteria/, 'limitation is carried into CI output');
  assert.match(summary, /Readiness signal only/);
  assert.match(summary, /does not measure rankings/);
});

test('CLI ci command runs gates and writes a baseline', async () => {
  const cwd = await workspace();
  const server = await startFixtureServer('bad-robots', { protocol: 'http' });
  try {
    const common = [CLI, 'ci', server.url('/'), '--allow-private', '--rate-limit', '0', '--now', '2026-06-15T00:00:00Z'];
    const first = await exec(process.execPath, [...common, '--write-baseline', 'geo-baseline.json', '--json-file', 'geo-report/audit.json'], { cwd });
    assert.match(first.stdout, /## dsh-geo audit/);
    await fs.access(path.join(cwd, 'geo-baseline.json'));

    const second = await exec(process.execPath, [...common, '--baseline', 'geo-baseline.json', '--fail-on-regression'], { cwd });
    assert.match(second.stdout, /Compared with baseline/);

    await assert.rejects(
      exec(process.execPath, [...common, '--fail-under', '99'], { cwd }),
      (error) => {
        assert.equal(error.code, 3);
        assert.match(error.stderr, /below --fail-under 99/);
        return true;
      },
    );
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('the packaged action and examples are structurally complete', async () => {
  const action = await fs.readFile(path.join(ROOT, 'action.yml'), 'utf8');
  assert.match(action, /using: composite/);
  assert.match(action, /inputs:/);
  assert.match(action, /url:/);
  assert.match(action, /baseline:/);
  assert.match(action, /fail-under:/);
  assert.match(action, /fail-on-regression:/);
  // The action must call the real subcommand, not a fallback chain.
  assert.match(action, /"\$\{ARGS\[@\]\}"/);
  assert.doesNotMatch(action, /does not exist yet/);
  assert.equal(action.split('${{').length, action.split('}}').length, 'expressions are balanced');

  for (const name of ['geo-audit.yml', 'geo-baseline.yml']) {
    const example = await fs.readFile(path.join(ROOT, 'examples', name), 'utf8');
    assert.match(example, /uses: cobola\/dsh-geo@/);
  }
});

test('a baseline from another rubric version is not used as a score comparison', async () => {
  const cwd = await workspace();
  const server = await startFixtureServer('bad-robots', { protocol: 'http' });
  try {
    // An old baseline: same site, but scored by a different rule catalog. Using
    // it would report the ruler change as a site regression.
    const stale = {
      url: server.url('/'),
      score: {
        total: 90,
        startUrl: server.url('/'),
        rubricVersion: 'geo-rubric@1',
        version: 'score@1',
        findings: [],
        dimensions: [],
      },
    };
    await fs.writeFile(path.join(cwd, 'geo-baseline.json'), `${JSON.stringify(stale)}\n`);

    const result = await runCi({
      cwd,
      url: server.url('/'),
      scanOptions: { ...FIXTURE_SCAN_OPTIONS },
      baseline: 'geo-baseline.json',
      baselineOut: 'geo-baseline.json',
    });
    assert.equal(result.baselineStatus, 'different-rubric');
    assert.equal(result.diff, null, 'no score comparison across rubric versions');
    assert.match(result.summary, /different rubric or scoring version/);
    assert.equal(result.exitCode, 0, 'a skipped comparison is reported, not passed off as a regression');
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

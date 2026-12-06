/**
 * CLI smoke tests: the shipped entry point must produce the same pinned score
 * as the library, emit parseable JSON, and fail closed on bad usage.
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { startFixtureServer } from './fixtures/server.js';

const exec = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin', 'dsh-geo.js');

const commonArgs = ['--allow-private', '--insecure-tls', '--rate-limit', '0', '--now', '2026-06-15T00:00:00Z'];

test('CLI scan --json prints the pinned score and the full artifact', async () => {
  const server = await startFixtureServer('bad-robots');
  try {
    const args = [CLI, 'scan', server.url('/'), '--json', ...commonArgs];
    const first = await exec(process.execPath, args, { cwd: ROOT });
    const second = await exec(process.execPath, args, { cwd: ROOT });
    const payload = JSON.parse(first.stdout);
    assert.equal(payload.score.total, 77.2);
    assert.equal(payload.score.grade, 'B');
    assert.equal(payload.scan.pages.length, 5);
    assert.equal(payload.scan.robots.found, true);
    // Same site + same --now => byte-identical JSON (including the artifact).
    assert.equal(second.stdout, first.stdout);
  } finally {
    await server.close();
  }
});

test('CLI human output summarises dimensions and top fixes', async () => {
  const server = await startFixtureServer('good-static');
  try {
    const { stdout } = await exec(process.execPath, [CLI, 'scan', server.url('/'), ...commonArgs], { cwd: ROOT });
    assert.match(stdout, /Total score 100 \/ 100/);
    assert.match(stdout, /Discoverability/);
    assert.match(stdout, /Machine manifest/);
  } finally {
    await server.close();
  }
});

test('CLI usage errors exit non-zero', async () => {
  const help = await exec(process.execPath, [CLI, '--help'], { cwd: ROOT });
  assert.match(help.stdout, /Usage:/);

  await assert.rejects(
    exec(process.execPath, [CLI, 'scan'], { cwd: ROOT }),
    (error) => {
      assert.equal(error.code, 2);
      assert.match(error.stderr, /Missing <url>/);
      return true;
    },
  );

  await assert.rejects(
    exec(process.execPath, [CLI, 'scan', 'https://example.com', '--bogus'], { cwd: ROOT }),
    (error) => {
      assert.equal(error.code, 2);
      assert.match(error.stderr, /Unknown option/);
      return true;
    },
  );
});
test('scan --save writes reports, fix-plan and history work, and diff compares runs', async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-geo-cli-'));
  const server = await startFixtureServer('bad-robots', { protocol: 'http' });
  try {
    const scanArgs = [CLI, 'scan', server.url('/'), '--save', '--allow-private', '--rate-limit', '0'];
    const first = await exec(process.execPath, [...scanArgs, '--now', '2026-06-15T00:00:00Z'], { cwd });
    assert.match(first.stdout, /Saved: .dsh-geo\/latest\.json/);
    assert.match(first.stdout, /GEO audit/);

    const latest = JSON.parse(await fs.readFile(path.join(cwd, '.dsh-geo/latest.json'), 'utf8'));
    assert.equal(latest.score.total, 74.2);
    assert.equal(latest.scan.stats.pages, 5);
    await fs.access(path.join(cwd, '.dsh-geo/report.md'));

    const plan = await exec(process.execPath, [CLI, 'fix-plan', '--json'], { cwd });
    const planJson = JSON.parse(plan.stdout);
    assert.ok(planJson.actionCount > 0);
    await fs.access(path.join(cwd, '.dsh-geo/fix-plan.md'));

    const second = await exec(process.execPath, [...scanArgs, '--now', '2026-06-16T00:00:00Z'], { cwd });
    assert.match(second.stdout, /Compared with last scan 2026-06-15/);

    const history = JSON.parse((await exec(process.execPath, [CLI, 'history', '--json'], { cwd })).stdout);
    assert.equal(history.length, 2);

    const diff = JSON.parse((await exec(process.execPath, [CLI, 'diff', history[1].path, history[0].path, '--json'], { cwd })).stdout);
    assert.equal(diff.total.before, 74.2);
    assert.equal(diff.total.after, 74.2);
    assert.ok(diff.dimensions.length === 5);
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('--fail-under exits 3 and --dir outside .dsh-geo is refused', async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-geo-cli-'));
  const server = await startFixtureServer('bad-spa', { protocol: 'http' });
  try {
    await assert.rejects(
      exec(process.execPath, [CLI, 'scan', server.url('/'), '--allow-private', '--fail-under', '99', '--rate-limit', '0'], { cwd }),
      (error) => {
        assert.equal(error.code, 3);
        assert.match(error.stderr, /below --fail-under 99/);
        return true;
      },
    );
    await assert.rejects(
      exec(process.execPath, [CLI, 'scan', server.url('/'), '--save', '--dir', 'reports', '--allow-private', '--rate-limit', '0'], { cwd }),
      (error) => {
        assert.equal(error.code, 1);
        assert.match(error.stderr, /inside \.dsh-geo/);
        return true;
      },
    );
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('trend reads history and reports the overall change', async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-geo-cli-'));
  const server = await startFixtureServer('bad-robots', { protocol: 'http' });
  try {
    for (const now of ['2026-06-15T00:00:00Z', '2026-06-16T00:00:00Z']) {
      await exec(process.execPath, [CLI, 'scan', server.url('/'), '--save', '--allow-private', '--rate-limit', '0', '--now', now], { cwd });
    }
    const text = await exec(process.execPath, [CLI, 'trend', '--limit', '5'], { cwd });
    assert.match(text.stdout, /Last 2 scans/);
    assert.match(text.stdout, /Net change/);

    const json = await exec(process.execPath, [CLI, 'trend', '--json'], { cwd });
    const entries = JSON.parse(json.stdout);
    assert.equal(entries.length, 2);
    assert.ok(entries[0].scannedAt < entries[1].scannedAt, 'oldest first');
  } finally {
    await server.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('trend exits 4 when there is no history', async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-geo-cli-'));
  try {
    await assert.rejects(
      exec(process.execPath, [CLI, 'trend'], { cwd }),
      (error) => {
        assert.equal(error.code, 4);
        return true;
      },
    );
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

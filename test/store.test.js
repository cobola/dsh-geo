import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { buildFixPlan } from '../lib/report.js';
import {
  HISTORY_LIMIT, listAudits, readAuditFile, readFixPlan, readLatest, resolveStoreDir,
  resolveWorkspaceFile, readTrend, writeAudit, writeFixPlan,
} from '../lib/store.js';
import { makeReport, makeScan } from './helpers/report.js';

async function tempDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'dsh-geo-store-'));
}

test('resolveStoreDir keeps every write inside .dsh-geo/', async () => {
  const cwd = await tempDir();
  try {
    assert.equal(resolveStoreDir(cwd, '.dsh-geo'), path.join(cwd, '.dsh-geo'));
    assert.equal(resolveStoreDir(cwd, '.dsh-geo/audits'), path.join(cwd, '.dsh-geo/audits'));
    assert.equal(resolveStoreDir(cwd, undefined), path.join(cwd, '.dsh-geo'));
    assert.throws(() => resolveStoreDir(cwd, 'reports'), /inside \.dsh-geo/);
    assert.throws(() => resolveStoreDir(cwd, '.dsh-geo/../reports'), /inside \.dsh-geo/);
    assert.throws(() => resolveStoreDir(cwd, '/tmp/elsewhere'), /inside \.dsh-geo/);
    assert.throws(() => resolveWorkspaceFile(cwd, '../outside.json'), /inside the workspace/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('writeAudit persists latest, history and report.md; readLatest round-trips', async () => {
  const cwd = await tempDir();
  const storeDir = resolveStoreDir(cwd, '.dsh-geo');
  const scan = makeScan();
  const report = makeReport();
  try {
    assert.equal(await readLatest(storeDir), null);
    const paths = await writeAudit(storeDir, { scan, report, diff: null, previous: null });
    assert.ok(paths.latestPath.endsWith('latest.json'));
    assert.ok(paths.historyPath.includes(`${path.sep}history${path.sep}`));
    assert.ok(paths.reportPath.endsWith('report.md'));
    // No separate dashboard file: history is the single source of trend data.
    await assert.rejects(fs.access(path.join(storeDir, 'dashboard.json')), /ENOENT/);
    const trend = await readTrend(storeDir);
    assert.equal(trend.length, 1);
    assert.equal(trend[0].total, report.total);
    assert.equal(trend[0].url, scan.startUrl);

    const latest = await readLatest(storeDir);
    assert.equal(latest.formatVersion, 1);
    assert.equal(latest.url, scan.startUrl);
    assert.equal(latest.score.total, report.total);
    assert.equal(latest.scan.stats.pages, 1);

    const markdown = await fs.readFile(paths.reportPath, 'utf8');
    assert.match(markdown, /GEO audit report/);

    const entries = await listAudits(storeDir, 5);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].total, report.total);
    assert.equal(entries[0].url, scan.startUrl);

    const auditFile = await readAuditFile(paths.latestPath);
    assert.equal(auditFile.score.total, report.total);
    await assert.rejects(readAuditFile(path.join(cwd, 'missing.json')), /not found/i);
    await fs.writeFile(path.join(cwd, 'not-a-report.json'), '{"hello":1}\n');
    await assert.rejects(readAuditFile(path.join(cwd, 'not-a-report.json')), /Not an audit payload/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('history is bounded and listed newest first', async () => {
  const cwd = await tempDir();
  const storeDir = resolveStoreDir(cwd, '.dsh-geo');
  try {
    for (let index = 0; index < HISTORY_LIMIT + 2; index += 1) {
      const scannedAt = new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString();
      await writeAudit(storeDir, {
        scan: makeScan({ scannedAt }),
        report: makeReport({ scannedAt }),
        diff: null,
        previous: null,
      });
    }
    const entries = await listAudits(storeDir, 100);
    assert.equal(entries.length, HISTORY_LIMIT);
    assert.ok(entries[0].savedAt > entries[entries.length - 1].savedAt);
    const files = await fs.readdir(path.join(storeDir, 'history'));
    assert.equal(files.length, HISTORY_LIMIT);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('fix plans are written inside the store and can be read back', async () => {
  const cwd = await tempDir();
  const storeDir = resolveStoreDir(cwd, '.dsh-geo');
  const report = makeReport();
  try {
    assert.equal(await readFixPlan(storeDir), null);
    const plan = buildFixPlan(report, { scan: makeScan(), diff: null });
    const paths = await writeFixPlan(storeDir, plan);
    assert.ok(paths.planPath.endsWith('fix-plan.md'));
    const loaded = await readFixPlan(storeDir);
    assert.match(loaded.markdown, /GEO repair list/);
    assert.equal(loaded.json.actionCount, plan.actions.length);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('trend is derived from history, oldest first, without a duplicate file', async () => {
  const cwd = await tempDir();
  const storeDir = resolveStoreDir(cwd, '.dsh-geo');
  try {
    for (const [index, total] of [[0, 60], [1, 65], [2, 70]]) {
      const scannedAt = new Date(Date.UTC(2026, 0, 1 + index)).toISOString();
      const report = makeReport({ scannedAt, total });
      await writeAudit(storeDir, { scan: makeScan({ scannedAt }), report, diff: null, previous: null });
    }
    const trend = await readTrend(storeDir);
    assert.deepEqual(trend.map((entry) => entry.total), [60, 65, 70], 'oldest first');
    assert.ok(trend.every((entry) => entry.grade && entry.url));

    const limited = await readTrend(storeDir, 2);
    assert.deepEqual(limited.map((entry) => entry.total), [65, 70], 'limit keeps the newest');

    await assert.rejects(fs.access(path.join(storeDir, 'dashboard.json')), /ENOENT/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

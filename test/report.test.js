import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildFixPlan, comparableSites, diffReports, renderAuditMarkdown, summarizeReport,
} from '../lib/report.js';
import { makeFinding, makeReport } from './helpers/report.js';

test('diffReports classifies fixed, regressed and still-failing rules', () => {
  const previous = makeReport({ scannedAt: '2026-06-01T00:00:00.000Z', findings: [
    makeFinding('a.pass', 'discoverability', 'pass', 3, 'A pass'),
    makeFinding('b.fail', 'discoverability', 'fail', 3, 'B fail'),
    makeFinding('c.warn', 'parsability', 'warn', 2, 'C warn'),
    makeFinding('d.fail', 'citability', 'fail', 3, 'D fail'),
  ] });
  const current = makeReport({ scannedAt: '2026-06-15T00:00:00.000Z', findings: [
    makeFinding('a.pass', 'discoverability', 'fail', 3, 'A pass'),
    makeFinding('b.fail', 'discoverability', 'pass', 3, 'B fail'),
    makeFinding('c.warn', 'parsability', 'fail', 2, 'C warn'),
    makeFinding('d.fail', 'citability', 'fail', 3, 'D fail'),
  ] });

  const diff = diffReports(previous, current);
  assert.ok(diff);
  assert.equal(diff.total.before, previous.total);
  assert.equal(diff.total.after, current.total);
  assert.deepEqual(diff.fixed.map((entry) => entry.ruleId), ['b.fail']);
  assert.deepEqual(diff.regressed.map((entry) => entry.ruleId), ['a.pass']);
  assert.equal(diff.counts.stillFailing, 1);
  assert.deepEqual(diff.changed.map((entry) => `${entry.ruleId}:${entry.direction}`), ['c.warn:down']);
  assert.equal(diff.dimensions.length, 5);
  assert.equal(diff.previous.scannedAt, '2026-06-01T00:00:00.000Z');
});

test('diffReports returns null without both sides, and same-site comparison ignores www', () => {
  assert.equal(diffReports(null, makeReport()), null);
  assert.equal(diffReports(makeReport(), null), null);
  assert.equal(comparableSites('https://www.example.test/', 'https://example.test/about'), true);
  assert.equal(comparableSites('https://example.test/', 'https://other.test/'), false);
});

test('buildFixPlan orders by root-cause yield then effort, and is deterministic', () => {
  const report = makeReport();
  const context = { scan: { scannedAt: report.scannedAt, stats: { pages: 1, requested: 2 } }, diff: null };
  const first = buildFixPlan(report, context);
  const second = buildFixPlan(report, context);

  assert.equal(first.markdown, second.markdown);
  assert.deepEqual(first.json, second.json);
  assert.equal(first.actions.length, 4);

  // Ordering contract: yield (findings per unit of effort) first, then
  // cheapest item, then measured impact. Effort and rootCause never change the
  // membership of the list or any score.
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
    assert.ok(
      previousYield > currentYield
      || (previousYield === currentYield && previous.effort === current.effort && previous.impact >= current.impact)
      || (previousYield === currentYield && { trivial: 0, moderate: 1, architectural: 2 }[previous.effort] <= { trivial: 0, moderate: 1, architectural: 2 }[current.effort]),
      `ordering broken at ${index}: ${previous.ruleId} before ${current.ruleId}`,
    );
  }
  for (const action of first.actions) {
    assert.ok(['trivial', 'moderate', 'architectural'].includes(action.effort), `${action.ruleId} effort`);
    assert.equal(typeof action.rootCause, 'string', `${action.ruleId} rootCause`);
  }
  // Grouped view is present and consistent with the flat list.
  assert.ok(Array.isArray(first.json.rootCauses));
  assert.equal(first.json.rootCauses.reduce((sum, group) => sum + group.findings, 0), first.actions.length);
  assert.ok(first.actions.every((action) => action.status !== 'pass' && action.status !== 'skip'));
  assert.match(first.markdown, /# GEO 修复清单/);
  assert.match(first.markdown, /disc\.sitemap-present/);
  assert.match(first.markdown, /验收：重新扫描后规则/);
  assert.equal(first.json.actionCount, first.actions.length);
  assert.equal(first.json.url, report.startUrl);
});

test('buildFixPlan handles a fully passing report', () => {
  const findings = [
    makeFinding('disc.robots-present', 'discoverability', 'pass'),
    makeFinding('parse.title', 'parsability', 'pass'),
    makeFinding('cite.author', 'citability', 'pass'),
    makeFinding('trust.https', 'trust', 'pass'),
    makeFinding('manifest.llms-txt', 'manifest', 'pass'),
  ];
  const report = makeReport({ findings });
  const plan = buildFixPlan(report, { scan: null, diff: null });
  assert.equal(plan.actions.length, 0);
  assert.match(plan.markdown, /所有检查项均已通过/);
});

test('renderAuditMarkdown includes the five dimensions, counts and blocked note', () => {
  const report = makeReport({ blockedByRobots: true });
  const markdown = renderAuditMarkdown(report, { scan: { scannedAt: report.scannedAt, stats: { pages: 0, requested: 1, bytes: 0 } }, diff: null });
  assert.match(markdown, /\| 可发现性 \|/);
  assert.match(markdown, /robots\.txt 拒绝了扫描 UA/);
  assert.match(markdown, /检查项合计/);
});

test('summarizeReport bounds actions and keeps the score facts', () => {
  const summary = summarizeReport(makeReport(), { limit: 2 });
  assert.equal(summary.total, 37.5);
  assert.equal(summary.topActions.length, 2);
  assert.equal(summary.dimensions.length, 5);
  assert.equal(summary.counts.fail, 3);
});
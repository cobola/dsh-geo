import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildFixPlan, comparableSites, compareEngines, describeEngineMismatch, diffReports,
  renderAuditMarkdown, summarizeReport,
} from '../lib/report.js';
import { assertActionOrder } from './helpers/order.js';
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

test('buildFixPlan orders by measured impact, then cost, and is deterministic', () => {
  const report = makeReport();
  const context = { scan: { scannedAt: report.scannedAt, stats: { pages: 1, requested: 2 } }, diff: null };
  const first = buildFixPlan(report, context);
  const second = buildFixPlan(report, context);

  assert.equal(first.markdown, second.markdown);
  assert.deepEqual(first.json, second.json);
  assert.equal(first.actions.length, 4);

  // Ordering contract: measured impact descending; cost and root cause only
  // break ties. Neither ever changes the membership of the list or a score.
  assertActionOrder(first.actions);
  for (const action of first.actions) {
    assert.ok(['trivial', 'moderate', 'architectural'].includes(action.effort), `${action.ruleId} effort`);
    assert.equal(typeof action.rootCause, 'string', `${action.ruleId} rootCause`);
  }
  // Grouped view is present and consistent with the flat list.
  assert.ok(Array.isArray(first.json.rootCauses));
  assert.equal(first.json.rootCauses.reduce((sum, group) => sum + group.findings, 0), first.actions.length);
  assert.ok(first.actions.every((action) => action.status !== 'pass' && action.status !== 'skip'));
  assert.match(first.markdown, /# GEO repair list/);
  assert.match(first.markdown, /disc\.sitemap-present/);
  assert.match(first.markdown, /Acceptance: After rescanning, rule/);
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
  assert.match(plan.markdown, /All checks pass/);
});

test('renderAuditMarkdown includes the five dimensions, counts and blocked note', () => {
  const report = makeReport({ blockedByRobots: true });
  const markdown = renderAuditMarkdown(report, { scan: { scannedAt: report.scannedAt, stats: { pages: 0, requested: 1, bytes: 0 } }, diff: null });
  assert.match(markdown, /\| Discoverability \|/);
  assert.match(markdown, /robots\.txt refused the scan's user agent/);
  assert.match(markdown, /Checks total:/);
});

test('summarizeReport bounds actions and keeps the score facts', () => {
  const summary = summarizeReport(makeReport(), { limit: 2 });
  assert.equal(summary.total, 37.5);
  assert.equal(summary.topActions.length, 2);
  assert.equal(summary.dimensions.length, 5);
  assert.equal(summary.counts.fail, 3);
});
test('a reordered list is labelled as an ordering change, not a site change', () => {
  const before = makeReport({ sortVersion: 'sort@1' });
  const after = makeReport({ sortVersion: 'sort@2' });
  const diff = diffReports(before, after);

  assert.equal(diff.engines.scoresComparable, true, 'the ordering never changes a score');
  assert.equal(diff.engines.sort.same, false);
  const notes = describeEngineMismatch(diff);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /Ordering version sort@1 → sort@2/);
  assert.match(notes[0], /the score is unaffected/);
});

test('a score delta produced by a changed rubric is not attributed to the site', () => {
  const before = makeReport({ rubricVersion: 'geo-rubric@3' });
  const after = makeReport({ rubricVersion: 'geo-rubric@4' });
  const diff = diffReports(before, after);

  assert.equal(compareEngines(before, after).rubric.same, false);
  assert.equal(diff.engines.scoresComparable, false);
  const notes = describeEngineMismatch(diff);
  assert.ok(notes.some((note) => /Rules geo-rubric@3 → geo-rubric@4/.test(note)), notes.join(' | '));
  assert.ok(notes.some((note) => /cannot be attributed entirely to site changes/.test(note)), notes.join(' | '));
});

test('reports state the ordering identity and the impact behind each fix', () => {
  const report = makeReport({ sortVersion: 'sort@2' });
  const summary = summarizeReport(report);
  assert.equal(summary.sortVersion, 'sort@2');
  assert.equal(summary.rubricVersion, 'geo-rubric@1');
  assert.ok(summary.topActions.length > 0);
  assert.ok(summary.topActions.every((action) => typeof action.impact === 'number'));

  const plan = buildFixPlan(report, { scan: { scannedAt: report.scannedAt, stats: { pages: 1, requested: 2 } }, diff: null });
  assert.match(plan.markdown, /Ordering rule: sort by "how many points the total score would gain once this item is fixed"/);
  assert.match(plan.markdown, /Ordering version `sort@2`/);
  assert.match(plan.markdown, /about \+\d+(\.\d+)? points once fixed/);

  const audit = renderAuditMarkdown(report, { scan: null, diff: null });
  assert.match(audit, /Sorted by "how many points the total score would gain once this item is fixed"/);
  assert.match(audit, /about \+\d+ points once fixed/);
});

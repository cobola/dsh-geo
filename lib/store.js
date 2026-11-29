/**
 * Workspace-local audit storage.
 *
 * The plugin never writes outside `<cwd>/.dsh-geo/` (and subdirectories of it).
 * Layout:
 *
 *   .dsh-geo/latest.json            full { scan, score, diff } for the last run
 *   .dsh-geo/history/<scannedAt>.json  one payload per run (bounded to 50)
 *   .dsh-geo/report.md              human-readable summary
 *   .dsh-geo/fix-plan.md/.json      latest generated fix plan
 */
import fs from 'node:fs/promises';
import path from 'node:path';

import { REPORT_FORMAT_VERSION, renderAuditMarkdown } from './report.js';

export const STORE_DIRNAME = '.dsh-geo';
export const FORMAT_VERSION = REPORT_FORMAT_VERSION;
export const HISTORY_LIMIT = 50;
export const DASHBOARD_TREND_LIMIT = 24;

/**
 * Resolve the configured report directory, refusing anything outside `.dsh-geo/`.
 * @param {string} cwd Session workspace root.
 * @param {string} [configured]
 */
export function resolveStoreDir(cwd, configured = STORE_DIRNAME) {
  const root = path.resolve(cwd);
  const allowed = path.join(root, STORE_DIRNAME);
  const candidate = path.resolve(root, configured || STORE_DIRNAME);
  if (candidate !== allowed && !candidate.startsWith(`${allowed}${path.sep}`)) {
    throw new Error(`reportDir must stay inside ${STORE_DIRNAME}/ (got: ${configured})`);
  }
  return candidate;
}

/** Resolve a user-supplied report path, confined to the workspace. */
export function resolveWorkspaceFile(cwd, filePath) {
  const root = path.resolve(cwd);
  const resolved = path.resolve(root, filePath);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error(`report path must stay inside the workspace (got: ${filePath})`);
  }
  return resolved;
}

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function writeFileAtomic(file, content) {
  const temp = `${file}.tmp`;
  await fs.writeFile(temp, content, 'utf8');
  await fs.rename(temp, file);
}

async function writeJsonAtomic(file, value) {
  await writeFileAtomic(file, `${JSON.stringify(value, null, 2)}\n`);
}

function historyName(scannedAt) {
  const base = String(scannedAt ?? new Date(0).toISOString()).replace(/[:.]/g, '-');
  return `${base}.json`;
}

async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw new Error(`Cannot read ${file}: ${error.message}`);
  }
}

/**
 * Read the last audit payload.
 * @param {string} storeDir
 */
export async function readLatest(storeDir) {
  return readJson(path.join(storeDir, 'latest.json'));
}

/**
 * Persist one audit, its Markdown summary, and (bounded) history entry.
 * @param {string} storeDir
 * @param {{scan: object, report: object, diff?: object|null, previous?: object|null}} audit
 */
export async function writeAudit(storeDir, { scan, report, diff = null, previous = null }) {
  await ensureDir(storeDir);
  const historyDir = path.join(storeDir, 'history');
  await ensureDir(historyDir);

  const payload = {
    formatVersion: FORMAT_VERSION,
    savedAt: scan.scannedAt,
    url: scan.startUrl,
    origin: scan.origin,
    scan,
    score: report,
    diff,
    previous: previous
      ? {
        scannedAt: previous.savedAt ?? previous.scan?.scannedAt ?? null,
        total: previous.score?.total ?? null,
        grade: previous.score?.grade ?? null,
      }
      : null,
  };

  const latestPath = path.join(storeDir, 'latest.json');
  const historyPath = path.join(historyDir, historyName(scan.scannedAt));
  const reportPath = path.join(storeDir, 'report.md');
  const dashboardPath = path.join(storeDir, 'dashboard.json');

  await writeJsonAtomic(latestPath, payload);
  await writeJsonAtomic(historyPath, payload);
  await writeFileAtomic(reportPath, renderAuditMarkdown(report, { scan, diff }));
  await pruneHistory(historyDir);

  const previousDashboard = await readDashboard(storeDir);
  const dashboard = buildDashboard(scan, report, diff, previousDashboard);
  await writeJsonAtomic(dashboardPath, dashboard);

  return { latestPath, historyPath, reportPath, dashboardPath };
}

function dimensionSummary(dimensions) {
  return dimensions.map((dimension) => ({
    id: dimension.id,
    title: dimension.title,
    weight: dimension.weight,
    score: dimension.score,
    scored: dimension.scored !== false,
  }));
}

function buildDashboard(scan, report, diff, previousDashboard) {
  const priorTrend = Array.isArray(previousDashboard?.trend) ? previousDashboard.trend : [];
  const trend = [...priorTrend, {
    scannedAt: scan.scannedAt,
    total: report.total,
    grade: report.grade,
    url: scan.startUrl,
  }]
    .filter((entry) => entry && typeof entry.total === 'number' && entry.scannedAt)
    .slice(-DASHBOARD_TREND_LIMIT);

  return {
    formatVersion: FORMAT_VERSION,
    generatedAt: scan.scannedAt,
    url: scan.startUrl,
    origin: scan.origin,
    current: {
      total: report.total,
      grade: report.grade,
      gradeLabel: report.gradeLabel,
      counts: report.counts,
      dimensions: dimensionSummary(report.dimensions),
      platforms: (report.platforms ?? []).map((platform) => ({
        id: platform.id,
        title: platform.title,
        total: platform.total,
        counts: platform.counts,
      })),
    },
    previous: diff
      ? {
        scannedAt: diff.previous.scannedAt,
        total: diff.previous.total,
        grade: diff.previous.grade,
        dimensions: diff.dimensions.map((dimension) => ({
          id: dimension.id,
          before: dimension.before,
          after: dimension.after,
          delta: dimension.delta,
        })),
      }
      : null,
    delta: diff
      ? {
        total: diff.total.delta,
        fixed: diff.fixed.map((entry) => entry.ruleId),
        regressed: diff.regressed.map((entry) => entry.ruleId),
        stillFailing: diff.counts.stillFailing,
        dimensions: diff.dimensions,
      }
      : null,
    trend,
    actions: report.actions.slice(0, 5).map((action) => ({
      ruleId: action.ruleId,
      dimensionTitle: action.dimensionTitle,
      title: action.title,
      status: action.status,
      weight: action.weight,
      evidence: action.evidence,
      fix: action.fix,
    })),
  };
}

/** Read the latest dashboard payload, or null. */
export async function readDashboard(storeDir) {
  return readJson(path.join(storeDir, 'dashboard.json'));
}

async function pruneHistory(historyDir) {
  const names = (await fs.readdir(historyDir))
    .filter((name) => name.endsWith('.json'))
    .sort()
    .reverse();
  const stale = names.slice(HISTORY_LIMIT);
  await Promise.all(stale.map((name) => fs.rm(path.join(historyDir, name), { force: true })));
}

/**
 * List saved audits, newest first.
 * @param {string} storeDir
 * @param {number} [limit]
 */
export async function listAudits(storeDir, limit = 20) {
  const historyDir = path.join(storeDir, 'history');
  let names;
  try {
    names = (await fs.readdir(historyDir)).filter((name) => name.endsWith('.json')).sort().reverse();
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
  const entries = [];
  for (const name of names.slice(0, limit)) {
    const payload = await readJson(path.join(historyDir, name));
    if (!payload?.score) continue;
    entries.push({
      file: name,
      path: path.join(historyDir, name),
      savedAt: payload.savedAt ?? null,
      url: payload.url ?? null,
      total: payload.score.total,
      grade: payload.score.grade,
    });
  }
  return entries;
}

/**
 * Read one audit payload file.
 * @param {string} file
 */
export async function readAuditFile(file) {
  const payload = await readJson(file);
  if (!payload) throw new Error(`Audit file not found: ${file}`);
  if (!payload.score) throw new Error(`Not an audit payload: ${file}`);
  return payload;
}

/**
 * Write the generated fix plan.
 * @param {string} storeDir
 * @param {{markdown: string, json: object}} plan
 */
export async function writeFixPlan(storeDir, plan) {
  await ensureDir(storeDir);
  const planPath = path.join(storeDir, 'fix-plan.md');
  const jsonPath = path.join(storeDir, 'fix-plan.json');
  await writeFileAtomic(planPath, plan.markdown);
  await writeJsonAtomic(jsonPath, plan.json);
  return { planPath, jsonPath };
}

/**
 * Read the last fix plan, when one exists.
 * @param {string} storeDir
 */
export async function readFixPlan(storeDir) {
  try {
    const markdown = await fs.readFile(path.join(storeDir, 'fix-plan.md'), 'utf8');
    const json = await readJson(path.join(storeDir, 'fix-plan.json'));
    return { markdown, json };
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}
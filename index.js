/**
 * Host half of the dsh-geo bundle.
 *
 * Registers the two model-facing tools:
 *   - geo_scan: audit a site and persist the report under `<cwd>/.dsh-geo/`
 *   - geo_fix_plan: turn the latest (or a named) audit into a prioritized plan
 *
 * Tools are registered as raw JSON-Schema definitions (the registry validates
 * the declared shape; argument semantics are checked in `execute`), which keeps
 * the bundle free of extra runtime packages except the Config schema.
 */

import path from 'node:path';

import z from '@deepseek-ai/schemastery';

import { auditSite, persistAudit, planFromReport } from './lib/audit.js';
import { summarizeReport } from './lib/report.js';
import { resolveStoreDir } from './lib/store.js';

export const name = 'dsh-geo';

/** Services the tools need; `workingDirectory` supplies the session workspace. */
export const inject = ['tools', 'workingDirectory'];

const DEFAULT_SCAN = {
  maxPages: 6,
  respectRobots: true,
  rateLimitMs: 250,
  timeoutMs: 10_000,
  maxBytes: 1_500_000,
  reportDir: '.dsh-geo',
  permitPrivateTargets: false,
};

export const Config = z.object({
  maxPages: z.number().min(1).max(50).default(DEFAULT_SCAN.maxPages).volatile()
    .description('Pages to crawl per scan (1–50).'),
  respectRobots: z.boolean().default(DEFAULT_SCAN.respectRobots).volatile()
    .description('Honor robots.txt for every request. Leave on for public sites.'),
  rateLimitMs: z.number().min(0).max(60_000).default(DEFAULT_SCAN.rateLimitMs).volatile()
    .description('Minimum interval between requests to one host, in milliseconds.'),
  timeoutMs: z.number().min(500).max(120_000).default(DEFAULT_SCAN.timeoutMs).volatile()
    .description('Per-request timeout, in milliseconds.'),
  maxBytes: z.number().min(65_536).max(20_000_000).default(DEFAULT_SCAN.maxBytes).volatile()
    .description('Maximum decoded response size per request, in bytes.'),
  reportDir: z.string().default(DEFAULT_SCAN.reportDir).volatile()
    .description('Report directory, relative to the session workspace and confined to .dsh-geo/.'),
  permitPrivateTargets: z.boolean().default(DEFAULT_SCAN.permitPrivateTargets).volatile()
    .description('Allow tools to audit loopback/private targets when a call passes allow_private.'),
});

function readConfig(config = {}) {
  const get = (key) => {
    const value = config[key];
    if (value !== null && typeof value === 'object' && typeof value.get === 'function') return value.get();
    return value === undefined ? DEFAULT_SCAN[key] : value;
  };
  return {
    maxPages: get('maxPages'),
    respectRobots: get('respectRobots'),
    rateLimitMs: get('rateLimitMs'),
    timeoutMs: get('timeoutMs'),
    maxBytes: get('maxBytes'),
    reportDir: get('reportDir'),
    permitPrivateTargets: get('permitPrivateTargets'),
  };
}

async function sessionCwd(ctx, exec) {
  if (exec.agent === undefined) {
    throw new Error('geo tools need an agent session with a working directory');
  }
  const cwd = await ctx.workingDirectory.ensure(exec.agent, exec.signal);
  if (!cwd) throw new Error('geo tools could not resolve the session working directory');
  return cwd;
}

function assertHttpUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`url must be an absolute http(s) URL, got: ${value}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`url must use http or https, got: ${url.protocol}`);
  }
  return url.href;
}

function assertInteger(value, { name, min, max }) {
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

function assertIsoTime(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw new Error(`now must be an ISO-8601 timestamp, got: ${String(value)}`);
  }
  return value;
}

function relative(cwd, filePath) {
  return path.relative(cwd, filePath);
}

const scanParameters = {
  type: 'object',
  additionalProperties: false,
  required: ['url'],
  properties: {
    url: {
      type: 'string',
      description: 'Absolute http(s) URL of the site entry page to audit.',
    },
    max_pages: {
      type: 'integer',
      minimum: 1,
      maximum: 50,
      description: 'Override the configured crawl budget for this call.',
    },
    now: {
      type: 'string',
      description: 'ISO-8601 reference time for freshness checks. Reuse the previous value to isolate code changes from time passing.',
    },
    allow_private: {
      type: 'boolean',
      description: 'Audit a loopback/private target. Only works when permitPrivateTargets is enabled in the dsh-geo settings panel.',
    },
    save: {
      type: 'boolean',
      description: 'Persist the report into .dsh-geo/ and diff it against the previous scan. Defaults to true.',
    },
  },
};

const planParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    report_path: {
      type: 'string',
      description: 'Path to a saved report JSON inside the workspace. Defaults to latest.json in the configured report directory.',
    },
  },
};

const countsSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['pass', 'warn', 'fail', 'skip'],
  properties: {
    pass: { type: 'integer' },
    warn: { type: 'integer' },
    fail: { type: 'integer' },
    skip: { type: 'integer' },
  },
};

const scanOutputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'url', 'scannedAt', 'pages', 'total', 'grade', 'gradeLabel', 'counts',
    'dimensions', 'topActions', 'pillars', 'platforms', 'blockedByRobots', 'paths',
  ],
  properties: {
    url: { type: 'string' },
    scannedAt: { type: 'string' },
    pages: { type: 'integer' },
    total: { type: 'number' },
    grade: { type: 'string' },
    gradeLabel: { type: 'string' },
    counts: countsSchema,
    dimensions: { type: 'array', items: { type: 'object', additionalProperties: true } },
    topActions: { type: 'array', items: { type: 'object', additionalProperties: true } },
    pillars: { type: 'array', items: { type: 'object', additionalProperties: true } },
    platforms: { type: 'array', items: { type: 'object', additionalProperties: true } },
    blockedByRobots: { type: 'boolean' },
    comparison: { type: 'object', additionalProperties: true },
    paths: { type: 'object', additionalProperties: true },
  },
};

const planOutputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['url', 'total', 'grade', 'actionCount', 'topActions', 'planPath', 'jsonPath'],
  properties: {
    url: { type: 'string' },
    total: { type: 'number' },
    grade: { type: 'string' },
    actionCount: { type: 'integer' },
    topActions: { type: 'array', items: { type: 'object', additionalProperties: true } },
    comparison: { type: 'object', additionalProperties: true },
    planPath: { type: 'string' },
    jsonPath: { type: 'string' },
  },
};

function scanRender(args, value) {
  const lines = [];
  lines.push(`GEO score: ${value.total}/100 (${value.grade} ${value.gradeLabel}) — ${value.url}`);
  lines.push(`${value.pages} page(s), ${value.counts.pass} pass / ${value.counts.warn} partial / ${value.counts.fail} fail / ${value.counts.skip} n/a`);
  lines.push('');
  for (const dimension of value.dimensions) {
    lines.push(`- ${dimension.title}: ${dimension.score} (weight ${dimension.weight})`);
  }
  if (Array.isArray(value.pillars) && value.pillars.length > 0) {
    lines.push(`- pillars: ${value.pillars.map((pillar) => `${pillar.title} ${pillar.score}`).join(' · ')}`);
  }
  for (const platform of value.platforms ?? []) {
    lines.push(`- ${platform.title} (platform, not in Core score): ${platform.total}`);
  }
  if (value.blockedByRobots) {
    lines.push('');
    lines.push('robots.txt refused the audit; no pages were fetched.');
  }
  if (value.topActions.length > 0) {
    lines.push('');
    lines.push('Top priorities:');
    value.topActions.forEach((action, index) => {
      lines.push(`${index + 1}. [${action.dimensionTitle} ${action.weight}] ${action.title} — ${action.evidence}`);
      lines.push(`   fix: ${action.fix}`);
    });
  }
  if (value.comparison && typeof value.comparison.totalDelta === 'number') {
    lines.push('');
    lines.push(`Compared with ${value.comparison.previousScannedAt}: ${value.comparison.before} → ${value.comparison.after} (${value.comparison.totalDelta >= 0 ? '+' : ''}${value.comparison.totalDelta})`);
  }
  if (value.paths.latest) {
    lines.push('');
    lines.push(`Saved: ${value.paths.latest} (history ${value.paths.history}, summary ${value.paths.report})`);
  }
  lines.push('Next: run geo_fix_plan to write an ordered repair list. Review it, apply changes in your normal workflow, then run geo_scan again; the tools never edit the site.');
  return [{ type: 'text', text: lines.join('\n') }];
}

function planRender(args, value) {
  const lines = [];
  lines.push(`GEO fix plan: ${value.url} — ${value.total}/100 (${value.grade}), ${value.actionCount} action(s)`);
  lines.push(`Markdown: ${value.planPath}`);
  lines.push(`JSON: ${value.jsonPath}`);
  if (value.topActions.length > 0) {
    lines.push('');
    value.topActions.forEach((action, index) => {
      lines.push(`${index + 1}. [${action.dimensionTitle} ${action.weight}] ${action.title} — ${action.evidence}`);
      lines.push(`   fix: ${action.fix}`);
    });
  }
  return [{ type: 'text', text: lines.join('\n') }];
}


/**
 * Bounded facts for the in-chat tool card. The card renders this instead of
 * parsing model-facing prose, so the numbers a developer sees in the transcript
 * are the same ones the tool returned.
 * @param value - the tool's canonical output value.
 */
export function scanPresentation(value) {
  return {
    kind: 'geo-scan',
    url: value.url,
    total: value.total,
    grade: value.grade,
    gradeLabel: value.gradeLabel,
    pages: value.pages,
    counts: value.counts,
    blockedByRobots: value.blockedByRobots,
    dimensions: (value.dimensions ?? []).map((dimension) => ({
      title: dimension.title,
      score: dimension.score,
      weight: dimension.weight,
    })),
    pillars: (value.pillars ?? []).map((pillar) => ({
      title: pillar.title,
      score: pillar.score,
    })),
    platforms: (value.platforms ?? []).map((platform) => ({
      title: platform.title,
      total: platform.total,
      ...(platform.limitation ? { limitation: platform.limitation } : {}),
    })),
    actions: (value.topActions ?? []).slice(0, 3).map((action) => ({
      ruleId: action.ruleId,
      dimensionTitle: action.dimensionTitle,
      title: action.title,
      evidence: action.evidence,
      fix: action.fix,
    })),
    comparison: value.comparison ?? null,
    paths: value.paths ?? {},
  };
}

/** Presentation payload for the fix-plan card. */
export function planPresentation(value) {
  return {
    kind: 'geo-fix-plan',
    url: value.url,
    total: value.total,
    grade: value.grade,
    actionCount: value.actionCount,
    actions: (value.topActions ?? []).slice(0, 3).map((action) => ({
      ruleId: action.ruleId,
      dimensionTitle: action.dimensionTitle,
      title: action.title,
      evidence: action.evidence,
      fix: action.fix,
    })),
    comparison: value.comparison ?? null,
    planPath: value.planPath,
    jsonPath: value.jsonPath,
  };
}

export function apply(ctx, config) {
  const scanDefinition = {
    name: 'geo_scan',
    description: [
      'Read-only, reproducible audit of a public website’s crawlability, parseability, and citation-ready structure across 45 auditable checks and five dimensions.',
      'Fetches raw HTML only. By default it honors robots.txt, refuses private/cloud-metadata destinations, and rate-limits requests; robots and private-target access are configurable in Settings → Website visibility audit.',
      'Saves the full report to .dsh-geo/ in the session workspace, diffs it against the previous scan of the same site, and returns a bounded summary with evidence and fixes.',
      'It never edits the site, measures rankings or traffic, or guarantees AI citations. Review the evidence, apply changes in your normal workflow, then re-run with the same reference time to verify repairs.',
    ].join(' '),
    parameters: scanParameters,
    output: { schema: scanOutputSchema, render: scanRender, presentationMeta: (args, value) => scanPresentation(value) },
    timeoutMs: 180_000,
    async execute(args, exec) {
      if (exec.signal.aborted) throw exec.signal.reason ?? new Error('scan aborted');
      const input = args !== null && typeof args === 'object' ? args : {};
      const url = assertHttpUrl(input.url);
      const cfg = readConfig(config);
      const maxPages = assertInteger(input.max_pages, { name: 'max_pages', min: 1, max: 50 }) ?? cfg.maxPages;
      const now = assertIsoTime(input.now);
      if (input.allow_private === true && cfg.permitPrivateTargets !== true) {
        throw new Error('allow_private requires enabling "permitPrivateTargets" in the dsh-geo settings panel');
      }
      if (input.save !== undefined && typeof input.save !== 'boolean') throw new Error('save must be a boolean');

      const cwd = await sessionCwd(ctx, exec);
      // Validate the report directory before spending a crawl on a bad path.
      resolveStoreDir(cwd, cfg.reportDir);
      const save = input.save !== false;

      const { scan, report } = await auditSite(url, {
        maxPages,
        respectRobots: cfg.respectRobots,
        rateLimitMs: cfg.rateLimitMs,
        timeoutMs: cfg.timeoutMs,
        maxBytes: cfg.maxBytes,
        allowPrivate: input.allow_private === true,
        signal: exec.signal,
        now: now ?? undefined,
      });

      let persisted = null;
      if (save) persisted = await persistAudit(cwd, { scan, report, reportDir: cfg.reportDir });
      const diff = persisted?.diff ?? null;
      const summary = summarizeReport(report);
      const paths = {};
      if (persisted) {
        paths.latest = relative(cwd, persisted.paths.latestPath);
        paths.history = relative(cwd, persisted.paths.historyPath);
        paths.report = relative(cwd, persisted.paths.reportPath);
      }

      const value = {
        url: scan.startUrl,
        scannedAt: scan.scannedAt,
        pages: scan.stats.pages,
        total: summary.total,
        grade: summary.grade,
        gradeLabel: summary.gradeLabel,
        counts: summary.counts,
        dimensions: summary.dimensions,
        topActions: summary.topActions,
        pillars: summary.pillars,
        platforms: summary.platforms,
        blockedByRobots: Boolean(scan.blockedByRobots),
        paths,
      };
      if (diff) {
        value.comparison = {
          previousScannedAt: diff.previous.scannedAt,
          before: diff.total.before,
          after: diff.total.after,
          totalDelta: diff.total.delta,
          fixed: diff.fixed.length,
          regressed: diff.regressed.length,
          stillFailing: diff.counts.stillFailing,
        };
      }
      return value;
    },
  };

  const planDefinition = {
    name: 'geo_fix_plan',
    description: [
      'Turn the latest geo_scan report (or a named saved report) into an actionable repair plan.',
      'Groups every failed/partial rule by dimension, orders items by weighted impact, and gives evidence, the concrete change, and the verification condition for each.',
      'Writes .dsh-geo/fix-plan.md and .dsh-geo/fix-plan.json. It never edits the site; apply the changes with your own tools, then run geo_scan again.',
    ].join(' '),
    parameters: planParameters,
    output: { schema: planOutputSchema, render: planRender, presentationMeta: (args, value) => planPresentation(value) },
    async execute(args, exec) {
      if (exec.signal.aborted) throw exec.signal.reason ?? new Error('plan aborted');
      const input = args !== null && typeof args === 'object' ? args : {};
      if (input.report_path !== undefined && typeof input.report_path !== 'string') {
        throw new Error('report_path must be a string');
      }
      const cwd = await sessionCwd(ctx, exec);
      const cfg = readConfig(config);
      const { payload, plan, paths } = await planFromReport(cwd, {
        reportPath: input.report_path,
        reportDir: cfg.reportDir,
      });

      const value = {
        url: payload.url ?? payload.score.startUrl,
        total: payload.score.total,
        grade: payload.score.grade,
        actionCount: plan.actions.length,
        topActions: plan.actions.slice(0, 5),
        planPath: relative(cwd, paths.planPath),
        jsonPath: relative(cwd, paths.jsonPath),
      };
      if (payload.diff) {
        value.comparison = {
          previousScannedAt: payload.diff.previous.scannedAt,
          before: payload.diff.total.before,
          after: payload.diff.total.after,
          totalDelta: payload.diff.total.delta,
          regressed: payload.diff.counts.regressed,
        };
      }
      return value;
    },
  };

  ctx.tools.register(scanDefinition);
  ctx.tools.register(planDefinition);
}
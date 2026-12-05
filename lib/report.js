/**
 * Human reports, fix plans, and scan-to-scan diffs.
 *
 * Everything here is a pure function of score reports (plus the scan artifact
 * for header facts), so the Markdown and JSON written to `.dsh-geo/` are
 * reproducible for the same input.
 */

import { EFFORT_LABEL, EFFORT_ORDER, RULES, actionImpact, orderActions, toAction } from './rules.js';

export const REPORT_FORMAT_VERSION = 1;

/** What each root cause is, in the words a site owner would use. */
const ROOT_CAUSE_LABEL = {
  'crawler-policy': '抓取策略（robots 与可索引）',
  sitemap: 'sitemap 与提交',
  metadata: '标题、描述与日期等元数据',
  'page-structure': '标题层级与正文容器',
  'server-render': '服务端渲染（正文是否直出）',
  media: '图片与媒体',
  'structured-data': '结构化数据',
  'content-shape': '内容形态（问答、摘要、数字、来源）',
  'site-identity': '站点身份（关于、联系、隐私）',
  'entity-graph': '实体图（@id、sameAs、名称一致性）',
  'ai-preview': 'AI 展示控制（nosnippet、max-snippet、data-nosnippet）',
  'http-semantics': 'HTTP 语义（404、重定向、状态码）',
  transport: 'HTTPS 与安全响应头',
  'information-architecture': '内链与 URL 结构',
  internationalisation: '多语言标注',
  'machine-manifest': '机器可读清单（llms.txt、feed、Link）',
  'agent-integration': 'agent 可调用能力（WebMCP，可选）',
  other: '其他',
};

const STATUS_LABEL = {
  pass: '通过',
  warn: '部分通过',
  fail: '失败',
  skip: '不适用',
};

const STATUS_FACTOR = { pass: 1, warn: 0.5, fail: 0, skip: 0 };

function round1(value) {
  return Math.round(value * 10) / 10;
}

function signed(value) {
  if (value > 0) return `+${value}`;
  return String(value);
}

function siteHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return String(url ?? '').toLowerCase();
  }
}

/** Two reports can be compared only when they audit the same site. */
export function comparableSites(previousUrl, currentUrl) {
  return siteHost(previousUrl) === siteHost(currentUrl);
}

/**
 * Say whether two reports can be compared at all, and which part moved.
 *
 * A score delta is only attributable to the site when the ruler is unchanged:
 * a different rubric, scoring code or ordering between the two runs mixes "the
 * site changed" with "the tool changed". Reports must say which one happened
 * instead of letting the reader guess — a list that reorders across a tool
 * upgrade looks exactly like a site that changed.
 *
 * @param {object|null} previous
 * @param {object|null} current
 */
export function compareEngines(previous, current) {
  const field = (key) => ({
    previous: previous?.[key] ?? null,
    current: current?.[key] ?? null,
    same: (previous?.[key] ?? null) === (current?.[key] ?? null),
  });
  const rubric = field('rubricVersion');
  const score = field('version');
  const sort = field('sortVersion');
  return {
    rubric,
    score,
    sort,
    // Ordering moves the repair list and nothing else, so it is reported but
    // does not block a score comparison.
    scoresComparable: rubric.same && score.same,
  };
}

/**
 * Why a saved comparison may not mean what it looks like.
 *
 * Empty when both runs used the same rubric, scoring code and ordering. Each
 * entry is a sentence a report can print verbatim, in the user's language.
 * @param {object|null} diff
 */
export function describeEngineMismatch(diff) {
  const engines = diff?.engines;
  if (!engines) return [];
  const notes = [];
  if (!engines.scoresComparable) {
    const parts = [];
    if (!engines.rubric.same) parts.push(`规则 ${engines.rubric.previous ?? '未知'} → ${engines.rubric.current ?? '未知'}`);
    if (!engines.score.same) parts.push(`评分器 ${engines.score.previous ?? '未知'} → ${engines.score.current ?? '未知'}`);
    notes.push(`两次运行的版本不同（${parts.join('；')}），分数差不能全部算作站点变化；先复扫一次作为新基线，再比较。`);
  }
  if (!engines.sort.same) {
    notes.push(`排序版本 ${engines.sort.previous ?? '未知'} → ${engines.sort.current ?? '未知'}：修复清单的顺序会变，分数不受影响。`);
  }
  return notes;
}

/**
 * Compare a previous score report with the current one.
 * @param {object} previous
 * @param {object} current
 * @returns {object|null} null when either side is missing.
 */
export function diffReports(previous, current) {
  if (!previous || !current) return null;

  const before = new Map(previous.findings.map((finding) => [finding.id, finding.status]));
  const fixed = [];
  const regressed = [];
  const changed = [];
  let stillFailing = 0;

  for (const finding of current.findings) {
    const was = before.get(finding.id);
    if (was === undefined) continue;
    const now = finding.status;
    if (was === now) {
      if (now !== 'pass' && now !== 'skip') stillFailing += 1;
      continue;
    }
    if (now === 'pass') {
      if (was !== 'skip') fixed.push({ ruleId: finding.id, title: finding.title, dimension: finding.dimension, from: was });
    } else if (was === 'pass') {
      regressed.push({ ruleId: finding.id, title: finding.title, dimension: finding.dimension, to: now });
    } else if ((STATUS_FACTOR[now] ?? 0) > (STATUS_FACTOR[was] ?? 0)) {
      changed.push({ ruleId: finding.id, title: finding.title, dimension: finding.dimension, from: was, to: now, direction: 'up' });
    } else {
      changed.push({ ruleId: finding.id, title: finding.title, dimension: finding.dimension, from: was, to: now, direction: 'down' });
    }
  }

  return {
    previous: {
      startUrl: previous.startUrl,
      scannedAt: previous.scannedAt,
      total: previous.total,
      grade: previous.grade,
    },
    engines: compareEngines(previous, current),
    total: {
      before: previous.total,
      after: current.total,
      delta: round1(current.total - previous.total),
    },
    dimensions: current.dimensions.map((dimension) => {
      const old = previous.dimensions.find((entry) => entry.id === dimension.id);
      const beforeScore = old ? old.score : 0;
      return {
        id: dimension.id,
        title: dimension.title,
        before: beforeScore,
        after: dimension.score,
        delta: round1(dimension.score - beforeScore),
      };
    }),
    fixed,
    regressed,
    changed,
    counts: {
      fixed: fixed.length,
      regressed: regressed.length,
      changed: changed.length,
      stillFailing,
    },
  };
}

function escapeInline(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * A prioritized, grouped repair list derived from every non-pass finding.
 * @param {object} report
 * @param {{scan?: object, diff?: object|null}} [context]
 */
/**
 * Group actions by the fix they share, so a report can say "one change clears
 * these eight findings" instead of listing eight separate chores.
 * @param {Array<object>} actions
 */
export function groupByRootCause(actions) {
  const groups = new Map();
  for (const action of actions) {
    const group = groups.get(action.rootCause)
      ?? { rootCause: action.rootCause, findings: 0, impact: 0, efforts: new Set(), actions: [] };
    group.actions.push(action);
    group.findings += 1;
    group.impact = round1(group.impact + action.impact);
    group.efforts.add(action.effort);
    groups.set(action.rootCause, group);
  }
  return [...groups.values()]
    .map((group) => ({
      rootCause: group.rootCause,
      findings: group.findings,
      impact: group.impact,
      // The group is as easy as its hardest item: fixing half a root cause does
      // not remove the cause.
      effort: [...group.efforts].sort((a, b) => EFFORT_ORDER[b] - EFFORT_ORDER[a])[0],
      actions: group.actions,
    }))
    // A group is worth its summed measured impact, not its head count: eight
    // weight-5 findings must not outrank one weight-75 finding just by number.
    .sort((a, b) => b.impact - a.impact
      || (EFFORT_ORDER[a.effort] - EFFORT_ORDER[b.effort])
      || b.findings - a.findings
      || (a.rootCause < b.rootCause ? -1 : a.rootCause > b.rootCause ? 1 : 0));
}

export function buildFixPlan(report, context = {}) {
  const { scan = null, diff = null } = context;
  const actions = report.findings
    .filter((finding) => finding.status === 'fail' || finding.status === 'warn')
    .map((finding) => {
      const dimension = report.dimensions.find((entry) => entry.id === finding.dimension);
      return {
        ...toAction(finding, actionImpact(finding, dimension)),
        dimensionTitle: dimension?.title ?? finding.dimension,
        evidence: escapeInline(finding.evidence),
        fix: escapeInline(finding.fix),
        verify: `重新扫描后规则 \`${finding.id}\` 应为 pass`,
      };
    });

  // Same ordering as the score report, so the plan and the summary agree.
  actions.splice(0, actions.length, ...orderActions(actions));

  const generatedAt = scan?.scannedAt ?? report.scannedAt ?? null;
  const payload = {
    formatVersion: REPORT_FORMAT_VERSION,
    generatedAt,
    url: report.startUrl,
    rubricVersion: report.rubricVersion,
    score: { total: report.total, grade: report.grade, gradeLabel: report.gradeLabel },
    previous: diff ? diff.previous : null,
    actionCount: actions.length,
    actions,
    rootCauses: groupByRootCause(actions),
  };

  return {
    actions,
    json: payload,
    markdown: renderFixPlanMarkdown(report, actions, { scan, diff }),
  };
}

function renderFixPlanMarkdown(report, actions, { scan, diff }) {
  const lines = [];
  lines.push(`# GEO 修复清单 — ${report.startUrl}`);
  lines.push('');
  const facts = [
    `总分 **${report.total} / 100**（${report.grade} ${report.gradeLabel}）`,
    `规则版本 \`${report.rubricVersion}\``,
    ...(report.sortVersion ? [`排序版本 \`${report.sortVersion}\``] : []),
  ];
  if (scan?.scannedAt) facts.push(`扫描时间 ${scan.scannedAt}`);
  if (scan?.stats) facts.push(`抓取 ${scan.stats.pages} 页 / ${scan.stats.requested} 个请求`);
  if (diff) facts.push(`对照上次 ${diff.previous.scannedAt} ${diff.previous.total} → ${report.total}（${signed(diff.total.delta)}）`);
  lines.push(`> ${facts.join(' · ')}`);
  lines.push('');
  lines.push('排序规则：按「改完这条，总分大约涨几分」从大到小；涨幅相同时先改成本低的，再让同一根因的条目排在一起。这个涨幅由规则权重与该维度的权重算出，可以从上面的分数核对。**成本与根因是工程判断，不参与评分**，只影响先后；证据与验收条件都来自实测。');
  lines.push('');

  const groups = groupByRootCause(actions);
  if (groups.length > 1) {
    lines.push('## 按根因分组');
    lines.push('');
    lines.push('同一组里的失败通常一次改动就能一起解决。');
    lines.push('');
    lines.push('| 根因 | 条目 | 改完总分合计 | 内聚成本 |');
    lines.push('|---|---|---|---|');
    for (const group of groups) {
      lines.push(`| ${ROOT_CAUSE_LABEL[group.rootCause] ?? group.rootCause} | ${group.findings} | ${group.impact} | ${EFFORT_LABEL[group.effort]} |`);
    }
    lines.push('');
  }

  if (diff) {
    lines.push('## 与上次扫描相比');
    lines.push('');
    const engineNotes = describeEngineMismatch(diff);
    for (const note of engineNotes) lines.push(`> ${note}`);
    if (engineNotes.length > 0) lines.push('');
    const fixedList = diff.fixed.length > 0 ? diff.fixed.map((entry) => `\`${entry.ruleId}\``).join('、') : '无';
    const regressedList = diff.regressed.length > 0 ? diff.regressed.map((entry) => `\`${entry.ruleId}\``).join('、') : '无';
    lines.push(`- 已修复：${fixedList}`);
    lines.push(`- 出现回归：${regressedList}`);
    lines.push(`- 仍未通过：${diff.counts.stillFailing} 项`);
    lines.push('');
  }

  if (actions.length === 0) {
    lines.push('## 结论');
    lines.push('');
    lines.push('所有检查项均已通过，没有需要修复的项。保持当前结构，并在每次内容或模板改动后复扫。');
    lines.push('');
    return `${lines.join('\n')}\n`;
  }

  lines.push('## 修复顺序');
  lines.push('');
  const top = actions.slice(0, 5);
  top.forEach((action, index) => {
    lines.push(`${index + 1}. **${action.dimensionTitle} / ${action.title}**（${STATUS_LABEL[action.status]}，权重 ${action.weight}，改完约 +${action.impact} 分，${action.effortLabel}）`);
    lines.push(`   - 证据：${action.evidence}`);
    lines.push(`   - 做法：${action.fix}`);
    lines.push(`   - 验收：${action.verify}`);
  });
  lines.push('');

  const dimensions = report.dimensions;
  for (const dimension of dimensions) {
    const own = actions.filter((action) => action.dimension === dimension.id);
    if (own.length === 0) continue;
    lines.push(`## ${dimension.title}（${dimension.score} / 100，权重 ${dimension.weight}）`);
    lines.push('');
    for (const action of own) {
      lines.push(`### [${action.ruleId}] ${action.title}`);
      lines.push('');
      lines.push(`- 状态：${STATUS_LABEL[action.status]}（权重 ${action.weight}）`);
      lines.push(`- 证据：${action.evidence}`);
      lines.push(`- 做法：${action.fix}`);
      lines.push(`- 验收：${action.verify}`);
      lines.push('');
    }
  }

  const platformActions = (report.platforms ?? []).flatMap((platform) =>
    (platform.actions ?? []).map((action) => ({ ...action, platformTitle: platform.title })));
  if (platformActions.length > 0) {
    lines.push('## 平台适配建议（不计入 Core 总分）');
    lines.push('');
    for (const action of platformActions) {
      lines.push(`### [${action.platformTitle}] ${action.title}`);
      lines.push('');
      lines.push(`- 状态：${STATUS_LABEL[action.status]}（权重 ${action.weight}）`);
      lines.push(`- 证据：${escapeInline(action.evidence)}`);
      lines.push(`- 做法：${escapeInline(action.fix)}`);
      lines.push('');
    }
  }

  lines.push('## 复扫');
  lines.push('');
  lines.push('改完代码后，用同一个站点与同一个参考时间复扫，才能把分数变化归因到改动本身：');
  lines.push('');
  lines.push('```sh');
  lines.push(`dsh-geo scan ${report.startUrl} --save --now ${scan?.scannedAt ?? '<首次扫描时间>'}`);
  lines.push('dsh-geo diff .dsh-geo/history/<改动前>.json .dsh-geo/latest.json');
  lines.push('```');
  lines.push('');
  lines.push('或者在 agent 会话里重新运行 `geo_scan`，报告会自动写入 `.dsh-geo/` 并与上次对比。');
  lines.push('');
  return `${lines.join('\n')}\n`;
}

/**
 * Markdown summary for one audit, written to `.dsh-geo/report.md`.
 * @param {object} report
 * @param {{scan?: object, diff?: object|null}} [context]
 */
export function renderAuditMarkdown(report, context = {}) {
  const { scan = null, diff = null } = context;
  const lines = [];
  lines.push(`# GEO 体检报告 — ${report.startUrl}`);
  lines.push('');
  lines.push(`> 总分 **${report.total} / 100**（${report.grade} ${report.gradeLabel}）· 规则 \`${report.rubricVersion}\`${scan?.scannedAt ? ` · 扫描时间 ${scan.scannedAt}` : ''}`);
  lines.push('');
  if (report.blockedByRobots) {
    lines.push('> **robots.txt 拒绝了扫描 UA**，本次没有抓取任何页面。修复 robots 或经所有者确认后使用 `--no-robots` 重扫。');
    lines.push('');
  }
  lines.push('## 五维得分');
  lines.push('');
  lines.push('| 维度 | 得分 | 权重 | 通过 | 部分 | 失败 | 不适用 |');
  lines.push('|---|---|---|---|---|---|---|');
  for (const dimension of report.dimensions) {
    const { pass, warn, fail, skip } = dimension.counts;
    lines.push(`| ${dimension.title} | ${dimension.score} | ${dimension.weight} | ${pass} | ${warn} | ${fail} | ${skip} |`);
  }
  lines.push('');
  lines.push(`检查项合计：通过 ${report.counts.pass} / 部分 ${report.counts.warn} / 失败 ${report.counts.fail} / 不适用 ${report.counts.skip}`);
  lines.push('');

  if (Array.isArray(report.pillars) && report.pillars.length > 0) {
    lines.push('## 三个支柱（同一批规则的第二个视图）');
    lines.push('');
    lines.push('| 支柱 | 分数 | 检查项 | 通过 | 部分 | 失败 |');
    lines.push('|---|---|---|---|---|---|');
    for (const pillar of report.pillars) {
      const { pass, warn, fail } = pillar.counts;
      lines.push(`| ${pillar.title} | ${pillar.score} | ${pillar.ruleCount} | ${pass} | ${warn} | ${fail} |`);
    }
    lines.push('');
  }

  if (Array.isArray(report.platforms) && report.platforms.length > 0) {
    lines.push('## 平台适配（参考，不计入 Core 总分）');
    lines.push('');
    lines.push('| 平台 | 分数 | 通过 | 部分 | 失败 | 不适用 |');
    lines.push('|---|---|---|---|---|---|');
    for (const platform of report.platforms) {
      const { pass, warn, fail, skip } = platform.counts;
      lines.push(`| ${platform.title} | ${platform.total} | ${pass} | ${warn} | ${fail} | ${skip} |`);
    }
    lines.push('');
    for (const platform of report.platforms) {
      if (platform.actions.length === 0) continue;
      lines.push(`**${platform.title}：**`);
      for (const action of platform.actions) {
        lines.push(`- ${action.title} — ${escapeInline(action.evidence)}`);
      }
      lines.push('');
    }
    const limitations = report.platforms.filter((platform) => platform.limitation);
    for (const platform of limitations) {
      lines.push(`> ${platform.title}：${escapeInline(platform.limitation)}`);
    }
    if (limitations.length > 0) lines.push('');
    lines.push('平台检查只反映该平台公开文档中的可验证事项，不代表该平台的排名或引用结果。');
    lines.push('');
  }

  if (diff) {
    lines.push('## 对照上次');
    lines.push('');
    const engineNotes = describeEngineMismatch(diff);
    for (const note of engineNotes) lines.push(`> ${note}`);
    if (engineNotes.length > 0) lines.push('');
    lines.push(`上次 ${diff.previous.scannedAt}：${diff.previous.total} → 本次 ${report.total}（${signed(diff.total.delta)}）`);
    lines.push('');
    for (const dimension of diff.dimensions) {
      if (dimension.delta === 0) continue;
      lines.push(`- ${dimension.title}：${dimension.before} → ${dimension.after}（${signed(dimension.delta)}）`);
    }
    if (diff.regressed.length > 0) {
      lines.push('');
      lines.push(`**回归项：** ${diff.regressed.map((entry) => `\`${entry.ruleId}\``).join('、')}`);
    }
    lines.push('');
  }

  const top = report.actions.slice(0, 8);
  if (top.length > 0) {
    lines.push('## 优先修复');
    lines.push('');
    lines.push('按「改完这条，总分大约涨几分」从大到小；涨幅相同时先改成本低的。');
    lines.push('');
    top.forEach((action, index) => {
      const cost = action.effortLabel ? `，${action.effortLabel}` : '';
      lines.push(`${index + 1}. **${action.dimensionTitle} · ${action.title}**（改完约 +${action.impact} 分${cost}）— ${action.evidence}`);
      lines.push(`   ${action.fix}`);
    });
    lines.push('');
  }

  if (scan?.stats) {
    lines.push('## 抓取概况');
    lines.push('');
    lines.push(`- 页面：${scan.stats.pages}（请求 ${scan.stats.requested} 次，传输 ${scan.stats.bytes} 字节）`);
    lines.push(`- robots.txt：${scan.robots?.found ? '存在' : '不存在'}`);
    lines.push(`- sitemap：${scan.sitemap?.valid ? `${scan.sitemap.urlCount} 个 URL` : '无可用 sitemap'}`);
    lines.push(`- llms.txt：${scan.llms?.found ? (scan.llms.valid ? '有效' : '存在但结构无效') : '不存在'}`);
    if (scan.errors?.length > 0) {
      lines.push(`- 抓取错误：${scan.errors.length} 条（详见 latest.json 的 \`errors\`）`);
    }
    lines.push('');
  }

  lines.push('完整的机器可读结果见 `.dsh-geo/latest.json`，修复清单见 `.dsh-geo/fix-plan.md`。');
  lines.push('');
  return lines.join('\n');
}

/**
 * Compact, model-facing summary of a score report.
 * @param {object} report
 * @param {{limit?: number}} [options]
 */
export function summarizeReport(report, options = {}) {
  const limit = options.limit ?? 5;
  return {
    total: report.total,
    grade: report.grade,
    gradeLabel: report.gradeLabel,
    // The two identities a reader needs to tell "my site changed" from "the
    // tool changed": the rubric moves scores, the ordering moves the list.
    rubricVersion: report.rubricVersion ?? null,
    sortVersion: report.sortVersion ?? null,
    counts: report.counts,
    dimensions: report.dimensions.map((dimension) => ({
      id: dimension.id,
      title: dimension.title,
      weight: dimension.weight,
      score: dimension.score,
      // A dimension whose checks are all optional or not applicable is excluded
      // from the total; without this flag the exclusion is invisible and the
      // score looks like a measured zero.
      scored: dimension.scored !== false,
      ruleCount: dimension.ruleCount ?? null,
    })),
    pillars: (report.pillars ?? []).map((pillar) => ({
      id: pillar.id,
      title: pillar.title,
      score: pillar.score,
      counts: pillar.counts,
      // How many rules the pillar score actually rests on.
      ruleCount: pillar.ruleCount ?? null,
      scored: pillar.scored !== false,
    })),
    platforms: (report.platforms ?? []).map((platform) => ({
      id: platform.id,
      title: platform.title,
      total: platform.total,
      counts: platform.counts,
      ...(platform.limitation ? { limitation: platform.limitation } : {}),
      actions: platform.actions.slice(0, 3).map((action) => ({
        ruleId: action.id,
        title: action.title,
        status: action.status,
        weight: action.weight,
        evidence: action.evidence,
        fix: action.fix,
      })),
    })),
    topActions: report.actions.slice(0, limit).map((action) => ({
      ruleId: action.ruleId,
      dimension: action.dimension,
      dimensionTitle: action.dimensionTitle,
      title: action.title,
      status: action.status,
      weight: action.weight,
      // The measured gap this fix closes, in the same unit the dimension scores
      // use. Without it the order looks arbitrary; with it the order is checkable.
      impact: action.impact ?? null,
      // Advisory ordering data: lets the model say which fix is cheap instead
      // of estimating cost itself.
      effort: action.effort ?? null,
      effortLabel: action.effortLabel ?? null,
      rootCause: action.rootCause ?? null,
      evidence: action.evidence,
      fix: action.fix,
    })),
  };
}
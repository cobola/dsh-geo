/**
 * Generate docs/RULES.md from the rubric.
 *
 * The rubric is code, so the reference table is generated rather than kept in
 * sync by hand. `test/rules.test.js` compares the checked-in file with this
 * output; run `npm run docs` after changing weights, titles or fixes.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DIMENSIONS, RUBRIC_VERSION, RULES } from '../lib/rules.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT = path.join(HERE, '..', 'docs', 'RULES.md');

export const FIXTURES = [
  { name: 'good-static', total: '100.0', grade: 'A+', pages: 5, note: '五维全部通过，用来证明满分可达' },
  { name: 'bad-spa', total: '33.4', grade: 'F', pages: 1, note: '正文只在 JavaScript 里，抓取器看到空壳' },
  { name: 'bad-robots', total: '76.4', grade: 'B', pages: 5, note: '内容可读；第三方 AI 爬虫封禁提示 warn，但 Googlebot 可抓取' },
  { name: 'bad-entity', total: '95.6', grade: 'A+', pages: 5, note: '结构完好，只有实体图错误：@id 分裂、类型冲突、sameAs 混入作品、声明了页面上不存在的名字' },
  { name: 'bad-preview', total: '98.5', grade: 'A+', pages: 5, note: '结构完好，但入口页 nosnippet + max-snippet:0 + data-nosnippet：自愿退出 AI 摘要' },
];

function table() {
  const lines = [];
  for (const dimension of DIMENSIONS) {
    lines.push(`### ${dimension.title}（${dimension.weight} 分）`);
    lines.push('');
    lines.push('| 规则 ID | 支柱 | 权重 | 改动成本 | 根因 | 检查项 | 修复建议 |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const rule of RULES.filter((entry) => entry.dimension === dimension.id)) {
      lines.push(`| \`${rule.id}\` | ${rule.pillar.toUpperCase()} | ${rule.weight} | ${rule.effort} | \`${rule.rootCause}\` | ${rule.title} | ${rule.fix.replaceAll('|', '\\|')} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function renderRulesDoc() {
  return `# GEO 评分规则（${RUBRIC_VERSION}）

本文件由 \`scripts/gen-docs.mjs\` 从 \`lib/rules.js\` 生成，请勿手工编辑。改规则后运行 \`npm run docs\`。

## 1. 总分怎么算

1. 每条规则返回一个状态：\`pass\`（通过）、\`warn\`（部分通过）、\`fail\`（失败）、\`skip\`（不适用）。
2. 规则得分系数：通过 = 1，部分通过 = 0.5，失败 = 0，不适用 = 0。
3. 维度分 = \`已获得权重 ÷ 适用权重 × 100\`，保留 1 位小数。\`skip\` 从分母中移除，避免“站点没有图片”这类无关项扣分。
4. 总分 = \`Σ(维度分 × 维度权重) ÷ 100\`。维度权重固定为 **可发现性 25 / 可解析性 20 / 可引用性 25 / 实体与信任 15 / 机器说明书 15**。
5. 等级：A+ ≥ 90，A ≥ 80，B ≥ 70，C ≥ 55，D ≥ 40，F < 40。

评分是 \`(扫描产物, 规则表, now)\` 的纯函数：不调用模型、不读系统时钟、不做随机抽样。\`now\` 只影响时效性检查，调用方必须显式传入（CLI 的 \`--now\`）才能保证跨天复现。

## 2. 规则表

改动成本与根因是工程判断，只影响修复清单的排序与分组，不参与任何评分。

共 ${RULES.length} 条规则，分归三个支柱：SEO ${RULES.filter((r) => r.pillar === 'seo').length} 条、AEO ${RULES.filter((r) => r.pillar === 'aeo').length} 条、GEO ${RULES.filter((r) => r.pillar === 'geo').length} 条。支柱是同一批规则的第二个视图，不改变 Core 总分。每条规则的通过条件、证据格式与失败阈值都在 \`lib/rules.js\` 的 \`evaluate()\` 中，运行时会把证据写进报告（\`findings[].evidence\`），因此报告本身就能说明为什么得分。

${table()}
## 3. fixture 与基线分数

每个 fixture 在固定参考时间 \`2026-06-15T00:00:00Z\` 下的基线分数由 \`test/fixtures.test.js\` 锁定：

| fixture | 总分 | 等级 | 页数 | 说明 |
|---|---|---|---|---|
${FIXTURES.map((fixture) => `| \`${fixture.name}\` | ${fixture.total} | ${fixture.grade} | ${fixture.pages} | ${fixture.note} |`).join('\n')}

任何规则或 fixture 的改动都会让这些数字变化，测试会立即失败。要更新基线，必须先确认改动是**有意的**，再同时修改 fixture 与测试中的期望值。

## 4. 扫描产物的边界

- 只读取原始 HTML，不渲染、不执行 JavaScript，因此规则看到的是检索管线看到的同一份内容。
- 抓取上限：默认 6 个页面、单响应 1.5 MB、单请求 10 秒（含整体截止时间）、同主机 250 ms 间隔；HTML 解析深度上限 256 层。
- robots.txt 默认对每一个请求生效，包括 \`/llms.txt\`、sitemap 和**每一次重定向跳转**。被拒绝的跳转不会被请求；入口被拒绝时扫描停止并标记 \`blockedByRobots\`。robots.txt 返回 5xx 或无法访问时按 RFC 9309 视为禁止抓取（可用 \`--no-robots\` 显式绕过）；空 200 视为全站允许。
- 跨站重定向被拒绝（\`FETCH_CROSS_SITE_REDIRECT\`），只允许同站点升级：\`http → https\`、裸域 → \`www\`。接受同站点跳转时会先重新加载目标源的 robots.txt，再继续抓取。
- 目标地址必须是公网 http(s)：拒绝回环、私网、链路本地、CGNAT、NAT64、6to4、Teredo、元数据地址；域名解析后钉在校验过的 IP 上，每个重定向跳转重新校验。请求走直连，不使用环境代理，避免代理代替我们解析/连接而绕过校验。
- 扫描引擎只返回 JSON 产物，本身不写文件。工具层（\`geo_scan\` / \`geo_fix_plan\`）与 CLI 的 \`--save\` 会把产物写入会话工作区的 \`<cwd>/.dsh-geo/\`：\`latest.json\`、\`history/\`、\`report.md\`、\`fix-plan.md/.json\`。路径被限制在 \`.dsh-geo/\` 内，越界会直接拒绝。
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, renderRulesDoc());
  process.stdout.write(`wrote ${path.relative(process.cwd(), OUTPUT)} (${RULES.length} rules)\n`);
}
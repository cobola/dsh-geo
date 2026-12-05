/**
 * Perplexity profile.
 *
 * Perplexity documents separate crawlers for indexing and for user-triggered
 * fetches. `PerplexityBot` builds the search index; `Perplexity-User` visits a
 * page because a person asked about it. Blocking only the second changes what
 * happens during a live answer without removing the site from the index.
 *
 * Sources (retrieved 2026-11-29):
 * - Perplexity crawlers
 *   https://docs.perplexity.ai/docs/resources/perplexity-crawlers
 *
 * Scope discipline: Perplexity publishes crawler identity and robots handling.
 * It does not publish a citation ranking formula, so no rule here models one.
 */
export const PERPLEXITY_PROFILE = {
  id: 'perplexity',
  title: 'Perplexity',
  limitation: 'Perplexity 公开了爬虫身份与 robots 遵循规则，未公开引用排序公式；本 profile 只检查抓取可达性与控制声明（Perplexity-User 官方说明通常不遵循 robots.txt，Disallow 对它基本无效）。',
  sources: [
    'https://docs.perplexity.ai/docs/resources/perplexity-crawlers',
    'https://www.perplexity.ai/help-center/en/articles/10354969-how-does-perplexity-follow-robots-txt',
  ],
  rules: [
    {
      id: 'perplexity.bot-access',
      weight: 4,
      title: 'PerplexityBot 可抓取',
      fix: '若希望被 Perplexity 检索，在 robots.txt 允许 PerplexityBot；它负责建立搜索索引。',
      evaluate({ scan }) {
        if (!scan.robots.found) return { status: 'pass', evidence: '无 robots.txt，默认允许 PerplexityBot' };
        if (scan.robots.unreachable) return { status: 'warn', evidence: 'robots.txt 不可访问，抓取状态不确定' };
        const access = scan.robots.crawlers?.PerplexityBot;
        if (!access) return { status: 'skip', evidence: '本次扫描未记录 PerplexityBot 状态' };
        if (!access.allowed) return { status: 'fail', evidence: 'robots.txt 禁止 PerplexityBot，站点无法进入其索引' };
        if (!access.named) return { status: 'warn', evidence: 'PerplexityBot 未被点名，按 * 规则放行' };
        return { status: 'pass', evidence: 'robots.txt 显式允许 PerplexityBot' };
      },
    },
    {
      id: 'perplexity.user-crawler',
      weight: 2,
      title: 'Perplexity-User 未被误封',
      fix: 'Perplexity-User 只用于用户提问时的实时抓取。单独禁止它不会移除已收录内容，但会让实时引用拿不到最新页面。',
      evaluate({ scan }) {
        if (!scan.robots.found) return { status: 'pass', evidence: '无 robots.txt，默认允许 Perplexity-User' };
        const access = scan.robots.crawlers?.['Perplexity-User'];
        if (!access) return { status: 'skip', evidence: '本次扫描未记录 Perplexity-User 状态' };
        if (!access.allowed) return { status: 'warn', evidence: 'Perplexity-User 被禁止，用户提问时的实时抓取会失败' };
        if (!access.named) return { status: 'pass', evidence: '未点名，按 * 规则放行' };
        return { status: 'pass', evidence: 'robots.txt 显式允许 Perplexity-User' };
      },
    },
    {
      id: 'perplexity.index-vs-fetch',
      weight: 2,
      title: '索引与实时抓取策略一致',
      fix: '检查两个 Perplexity 爬虫的配置是否符合意图：只封 Perplexity-User 保留索引，同时封两个则完全退出 Perplexity。',
      evaluate({ scan }) {
        if (!scan.robots.found) return { status: 'skip', evidence: '无 robots.txt，两者都依赖默认规则' };
        const index = scan.robots.crawlers?.PerplexityBot;
        const user = scan.robots.crawlers?.['Perplexity-User'];
        if (!index || !user) return { status: 'skip', evidence: '本次扫描未记录完整爬虫状态' };
        if (index.allowed && user.allowed) return { status: 'pass', evidence: '索引与实时抓取均允许' };
        if (index.allowed && !user.allowed) {
          return { status: 'pass', evidence: '保留索引、限制实时抓取（明确的取舍）' };
        }
        if (!index.allowed && user.allowed) {
          return { status: 'warn', evidence: '索引被禁但实时抓取允许：引用只能来自实时访问，稳定性依赖页面可访问' };
        }
        return { status: 'fail', evidence: '两个爬虫都被禁止，站点不会出现在 Perplexity 结果中' };
      },
    },
    {
      id: 'perplexity.content-reachable',
      weight: 2,
      title: '原始 HTML 有可读正文',
      fix: '保证正文出现在服务端输出的 HTML 中；实时抓取同样不保证执行完整脚本。',
      evaluate({ primary }) {
        if (!primary) return { status: 'fail', evidence: '未抓取到 HTML 入口页' };
        const length = primary.facts.contentLength ?? primary.facts.textLength;
        if (length >= 600) return { status: 'pass', evidence: `原始 HTML 含 ${length} 字正文` };
        if (length >= 250) return { status: 'warn', evidence: `原始 HTML 仅 ${length} 字正文` };
        return { status: 'fail', evidence: `原始 HTML 仅 ${length} 字正文，正文依赖脚本渲染` };
      },
    },
  ],
};

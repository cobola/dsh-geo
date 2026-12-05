/**
 * OpenAI Search profile.
 *
 * OpenAI documents two independently controlled crawlers, and the distinction
 * is the whole point of this profile: a site may allow `OAI-SearchBot` (used to
 * surface pages in search results) while disallowing `GPTBot` (used for model
 * training). Treating them as one "AI crawler" hides that choice.
 *
 * Sources (retrieved 2026-11-29):
 * - Overview of OpenAI crawlers
 *   https://developers.openai.com/api/docs/bots
 *
 * Scope discipline: OpenAI publishes which crawlers exist and how to control
 * them with robots.txt. It does not publish how ChatGPT chooses which pages to
 * cite, so no rule here claims to model citation ranking.
 */
export const OPENAI_PROFILE = {
  id: 'openai',
  title: 'OpenAI / ChatGPT',
  limitation: 'OpenAI 只公开了爬虫身份与 robots 控制方式，未公开 ChatGPT 如何选择引用页面；本 profile 只检查可抓取性与控制声明（ChatGPT-User 是用户触发访问，不决定搜索收录）。',
  sources: ['https://developers.openai.com/api/docs/bots'],
  rules: [
    {
      id: 'openai.searchbot-access',
      weight: 4,
      title: 'OAI-SearchBot 可抓取',
      fix: '若希望出现在 ChatGPT 搜索结果中，在 robots.txt 允许 OAI-SearchBot；它是搜索用途的独立爬虫，与训练用的 GPTBot 无关。',
      evaluate({ scan }) {
        if (!scan.robots.found) return { status: 'pass', evidence: '无 robots.txt，默认允许 OAI-SearchBot' };
        if (scan.robots.unreachable) return { status: 'warn', evidence: 'robots.txt 不可访问，抓取状态不确定' };
        const access = scan.robots.crawlers?.['OAI-SearchBot'];
        if (!access) return { status: 'skip', evidence: '本次扫描未记录 OAI-SearchBot 状态' };
        if (!access.allowed) return { status: 'fail', evidence: 'robots.txt 禁止 OAI-SearchBot，ChatGPT 搜索无法抓取' };
        if (!access.named) return { status: 'warn', evidence: 'OAI-SearchBot 未被点名，按 * 规则放行' };
        return { status: 'pass', evidence: 'robots.txt 显式允许 OAI-SearchBot' };
      },
    },
    {
      id: 'openai.searchbot-vs-training',
      weight: 2,
      title: '搜索与训练爬虫分开声明',
      fix: '把 OAI-SearchBot 与 GPTBot 分开写进 robots.txt：前者决定能否被搜索到，后者决定内容是否用于训练，混为一谈会误伤其一。',
      evaluate({ scan }) {
        if (!scan.robots.found) return { status: 'warn', evidence: '无 robots.txt，两个爬虫都依赖默认放行' };
        const search = scan.robots.crawlers?.['OAI-SearchBot'];
        const training = scan.robots.crawlers?.GPTBot;
        if (!search || !training) return { status: 'skip', evidence: '本次扫描未记录完整爬虫状态' };
        if (search.named && training.named) {
          return { status: 'pass', evidence: `OAI-SearchBot=${search.allowed ? 'allow' : 'deny'} / GPTBot=${training.allowed ? 'allow' : 'deny'}，两者均已点名` };
        }
        if (search.named || training.named) {
          const missing = search.named ? 'GPTBot' : 'OAI-SearchBot';
          return { status: 'warn', evidence: `只声明了其中一个，${missing} 依赖 * 规则` };
        }
        return { status: 'warn', evidence: '两个爬虫都未点名，搜索与训练策略无法区分' };
      },
    },
    {
      id: 'openai.no-accidental-block',
      weight: 3,
      title: '未因训练策略误伤搜索抓取',
      fix: '只封 GPTBot 不影响搜索；但若用 User-agent: * 或同时封禁两者来阻止训练，站点也会从 ChatGPT 搜索中消失。按需分开设置。',
      evaluate({ scan }) {
        if (!scan.robots.found) return { status: 'pass', evidence: '无 robots.txt，没有针对性封禁' };
        const search = scan.robots.crawlers?.['OAI-SearchBot'];
        const training = scan.robots.crawlers?.GPTBot;
        if (!search || !training) return { status: 'skip', evidence: '本次扫描未记录完整爬虫状态' };
        if (search.allowed && !training.allowed) {
          return { status: 'pass', evidence: '仅禁止 GPTBot，OAI-SearchBot 仍可抓取（常见且合理的配置）' };
        }
        if (!search.allowed && !training.allowed) {
          return { status: 'fail', evidence: '两个爬虫都被禁止，站点不会出现在 ChatGPT 搜索中' };
        }
        if (!search.allowed && training.allowed) {
          return { status: 'warn', evidence: 'OAI-SearchBot 被禁但 GPTBot 允许：不接受搜索可见，却允许训练使用内容' };
        }
        return { status: 'pass', evidence: '两个爬虫均可抓取' };
      },
    },
    {
      id: 'openai.content-reachable',
      weight: 2,
      title: '原始 HTML 有可读正文',
      fix: '保证正文出现在服务端输出的 HTML 中；只依赖客户端渲染的页面，对不执行脚本的抓取器不可读。',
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

/**
 * Bing / Copilot profile.
 *
 * Separate from the Core score: these checks reflect Bing's own documentation
 * and do not change the site's Core visibility score.
 *
 * Sources (retrieved 2026-11-29):
 * - Bing Webmaster Guidelines
 *   https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a
 * - Robots meta tags and attributes Bing supports
 *   https://www.bing.com/webmasters/help/robots-meta-tags-and-attributes-that-bing-supports-5198d240
 * - Sitemaps in AI-powered search
 *   https://blogs.bing.com/webmaster/July-2025/Keep-Content-Discoverable-with-Sitemaps-in-AI-Powered-Search
 * - AI Performance report (first-party citation data, webmasters only)
 *   https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b?topicid=9f8e7d6c
 */
export const BING_PROFILE = {
  id: 'bing',
  title: 'Bing / Copilot',
  sources: [
    'https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a',
    'https://www.bing.com/webmasters/help/robots-meta-tags-and-attributes-that-bing-supports-5198d240',
    'https://blogs.bing.com/webmaster/July-2025/Keep-Content-Discoverable-with-Sitemaps-in-AI-Powered-Search',
    'https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b?topicid=9f8e7d6c',
  ],
  limitation: 'Copilot / Bing AI 答案的引用数据在 Bing Webmaster Tools 的 AI Performance 报告里（2026-02 公测），本工具不访问该后台；本 profile 只检查 Bingbot 可抓取、robots 声明与结构化基础，不代表引用结果。',
  rules: [
    {
      id: 'bing.bingbot-access',
      weight: 4,
      title: 'Bingbot 可抓取',
      fix: '在 robots.txt 中允许 Bingbot 抓取公开页面；Bing Search 与 Copilot grounding 都依赖它。',
      evaluate({ scan }) {
        if (!scan.robots.found) return { status: 'pass', evidence: '无 robots.txt，默认允许 Bingbot' };
        if (scan.robots.unreachable) return { status: 'warn', evidence: 'robots.txt 不可访问，Bingbot 抓取可能受影响' };
        const access = scan.robots.bingbot ?? { allowed: true, previewAllowed: true };
        if (access.allowed === false) return { status: 'fail', evidence: 'robots.txt 明确禁止 Bingbot 抓取' };
        if (access.previewAllowed === false) return { status: 'warn', evidence: 'Bingbot 可抓取，但 BingPreview 被禁止' };
        return { status: 'pass', evidence: 'robots.txt 允许 Bingbot' };
      },
    },
    {
      id: 'bing.bingbot-directives',
      weight: 2,
      title: '页面级 bingbot 指令不误伤',
      fix: '避免在 meta name="bingbot" 或 X-Robots-Tag 中对公开页面使用 noindex；nosnippet 仅用于确实不应出现在摘要中的内容。',
      evaluate({ factsPages }) {
        if (factsPages.length === 0) return { status: 'fail', evidence: '未抓取到 HTML 页面' };
        const blocked = [];
        const nosnippet = [];
        for (const page of factsPages) {
          const meta = page.facts.metaBingbot ?? '';
          const header = (page.headers?.['x-robots-tag'] ?? '').toLowerCase();
          if (meta.includes('noindex') || /bingbot\s*:\s*[^,]*noindex/.test(header)) {
            blocked.push(page.path);
          } else if (meta.includes('nosnippet') || /bingbot\s*:\s*[^,]*nosnippet/.test(header)) {
            nosnippet.push(page.path);
          }
        }
        if (blocked.length > 0) return { status: 'fail', evidence: `bingbot noindex：${blocked.slice(0, 3).join(', ')}` };
        if (nosnippet.length > 0) return { status: 'warn', evidence: `bingbot nosnippet：${nosnippet.slice(0, 3).join(', ')}` };
        return { status: 'pass', evidence: '没有 bingbot 级别的 noindex/nosnippet 指令' };
      },
    },
    {
      id: 'bing.sitemap',
      weight: 2,
      title: 'XML sitemap 可供 Bing 使用',
      fix: '发布并声明 /sitemap.xml；Bing 持续支持 Sitemap 协议，它仍是 AI 搜索发现内容的基础信号。',
      evaluate({ scan }) {
        if (scan.sitemap.valid) return { status: 'pass', evidence: `${scan.sitemap.urlCount} 个 URL` };
        if (scan.sitemap.found) return { status: 'warn', evidence: 'sitemap 可访问但无有效 URL' };
        return { status: 'fail', evidence: '未找到可用的 XML sitemap' };
      },
    },
    {
      id: 'bing.webmaster-verification',
      weight: 1,
      title: 'Bing Webmaster 验证标识',
      fix: '在首页添加 <meta name="msvalidate.01" content="...">，用于 Bing Webmaster Tools 站点验证与 IndexNow 管理。',
      evaluate({ primary }) {
        if (!primary) return { status: 'fail', evidence: '未抓取到 HTML 入口页' };
        if (primary.facts.meta['msvalidate.01']) return { status: 'pass', evidence: '存在 msvalidate.01 验证 meta' };
        return { status: 'skip', evidence: '未提供 msvalidate.01；这是可选的站长平台验证标识' };
      },
    },
    {
      id: 'bing.snippet-controls',
      weight: 1,
      title: '使用 Bing 支持的摘要控制',
      fix: '如需对部分内容控制摘要展示，使用 Bing 支持的 data-nosnippet 属性，而不是整页 noindex。',
      evaluate({ factsPages }) {
        const pages = factsPages.filter((page) => (page.facts.dataNosnippetCount ?? 0) > 0);
        if (pages.length > 0) return { status: 'pass', evidence: `${pages.length} 个页面使用 data-nosnippet` };
        return { status: 'skip', evidence: '未使用 data-nosnippet；只有需要局部摘要控制时才需要' };
      },
    },
  ],
};
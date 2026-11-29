/**
 * Baidu Search profile.
 *
 * Separate from the Core score: nothing here changes a site's Core total.
 *
 * Scope discipline: only what Baidu documents publicly for its search and
 * webmaster platform is checked. Baidu has not published how 文心一言 / 百度 AI
 * 搜索 choose which pages to cite, so no rule here claims to model that. The
 * profile's `limitation` states this and the UI shows it.
 *
 * Sources (retrieved 2026-11-29):
 * - 百度搜索引擎优化指南 2.0
 *   https://ziyuan.baidu.com/college/articleinfo?id=193
 * - 百度移动搜索建站优化白皮书
 *   https://ziyuan.baidu.com/college/articleinfo?id=2315
 * - 百度搜索资源平台：普通收录 / sitemap / 主动推送说明
 *   https://ziyuan.baidu.com/college/videoinfo?id=3159
 */
export const BAIDU_PROFILE = {
  id: 'baidu',
  title: '百度搜索',
  limitation: '百度未公开文心一言 / 百度 AI 搜索选择引用来源的标准，本 profile 只检查其公开的搜索抓取与提交要求，不代表百度 AI 的引用结果。',
  sources: [
    'https://ziyuan.baidu.com/college/articleinfo?id=193',
    'https://ziyuan.baidu.com/college/articleinfo?id=2315',
    'https://ziyuan.baidu.com/college/videoinfo?id=3159',
  ],
  rules: [
    {
      id: 'baidu.baiduspider-access',
      weight: 4,
      title: 'Baiduspider 可抓取',
      fix: '在 robots.txt 中允许 Baiduspider 抓取公开页面；百度 PC 与移动端统一使用该 UA，封锁会让站点无法进入索引。',
      evaluate({ scan }) {
        if (!scan.robots.found) return { status: 'pass', evidence: '无 robots.txt，默认允许 Baiduspider' };
        if (scan.robots.unreachable) return { status: 'warn', evidence: 'robots.txt 不可访问，Baiduspider 抓取可能受阻' };
        const access = scan.robots.baiduspider ?? { allowed: true, renderAllowed: true };
        if (access.allowed === false) return { status: 'fail', evidence: 'robots.txt 明确禁止 Baiduspider 抓取' };
        if (access.renderAllowed === false) return { status: 'warn', evidence: 'Baiduspider 可抓取，但 Baiduspider-render 被禁止' };
        return { status: 'pass', evidence: 'robots.txt 允许 Baiduspider' };
      },
    },
    {
      id: 'baidu.robots-ascii',
      weight: 1,
      title: 'robots.txt 不含中文字符',
      fix: '百度蜘蛛不支持 robots.txt 中的中文字符；用 ASCII 路径书写规则，中文路径用 URL 编码形式。',
      evaluate({ scan }) {
        if (!scan.robots.found) return { status: 'skip', evidence: '没有 robots.txt，规则无需编码' };
        // Only rule values matter: Baidu reads paths, not comments, so a Chinese
        // comment after `#` is harmless.
        const effective = (scan.robots.text ?? '')
          .split(/\r?\n/)
          .map((line) => line.replace(/#.*$/, ''))
          .join('\n');
        const cjk = effective.match(/[\u3400-\u4dbf\u4e00-\u9fff\u3040-\u30ff]/g);
        if (cjk && cjk.length > 0) {
          return { status: 'warn', evidence: `robots.txt 规则值含 ${cjk.length} 个中日文字符，百度蜘蛛可能无法解析` };
        }
        return { status: 'pass', evidence: 'robots.txt 规则值全部为 ASCII 字符' };
      },
    },
    {
      id: 'baidu.sitemap',
      weight: 2,
      title: 'XML sitemap 可供百度提交',
      fix: '在网站根目录提供 XML 或 TXT sitemap，并在百度搜索资源平台提交；sitemap 用于缩短发现时间，不保证收录。',
      evaluate({ scan }) {
        if (scan.sitemap.valid) return { status: 'pass', evidence: `${scan.sitemap.urlCount} 个 URL（${scan.sitemap.url}）` };
        if (scan.sitemap.found) return { status: 'warn', evidence: 'sitemap 可访问但没有解析出有效 URL' };
        return { status: 'fail', evidence: '未找到可用的 XML sitemap' };
      },
    },
    {
      id: 'baidu.sitemap-at-root',
      weight: 1,
      title: 'sitemap 位于站点根目录',
      fix: '百度要求 sitemap 放在网站根目录（/sitemap.xml 或 /sitemap.txt）；放到子目录需要额外提交工具支持。',
      evaluate({ scan }) {
        if (!scan.sitemap.found) return { status: 'skip', evidence: '没有可用 sitemap' };
        let path = null;
        try {
          path = new URL(scan.sitemap.url).pathname;
        } catch {
          path = null;
        }
        if (path === null) return { status: 'skip', evidence: 'sitemap 地址无法解析' };
        const depth = path.split('/').filter(Boolean).length;
        if (depth === 1) return { status: 'pass', evidence: `sitemap 位于根目录：${path}` };
        return { status: 'warn', evidence: `sitemap 不在根目录：${path}` };
      },
    },
    {
      id: 'baidu.server-stability',
      weight: 2,
      title: '抓取返回稳定状态码',
      fix: '保证 Baiduspider 访问公开页面时稳定返回 200；频繁 5xx 或超时会导致抓取频次下降。',
      evaluate({ pages, scan }) {
        if (!Array.isArray(pages) || pages.length === 0) {
          return { status: 'fail', evidence: scan.blockedByRobots ? 'robots.txt 拒绝了扫描，无法验证抓取稳定性' : '未抓取到页面' };
        }
        const serverErrors = pages.filter((page) => page.status >= 500);
        const notFound = pages.filter((page) => page.status === 404);
        if (serverErrors.length > 0) {
          return { status: 'fail', evidence: `${serverErrors.length} 个页面返回 5xx` };
        }
        if (notFound.length > 0) {
          return { status: 'warn', evidence: `${notFound.length} 个页面返回 404` };
        }
        return { status: 'pass', evidence: `${pages.length} 个页面均在 4xx 以下` };
      },
    },
    {
      id: 'baidu.server-rendered-content',
      weight: 2,
      title: '正文直接输出，不依赖脚本',
      fix: '把正文放进服务端输出的 HTML（直出）；百度虽能渲染部分 JS 页面，但直出内容抓取更稳定。',
      evaluate({ primary }) {
        if (!primary) return { status: 'fail', evidence: '未抓取到 HTML 入口页' };
        const length = primary.facts.contentLength ?? primary.facts.textLength;
        if (length >= 600) return { status: 'pass', evidence: `原始 HTML 含 ${length} 字正文` };
        if (length >= 250) return { status: 'warn', evidence: `原始 HTML 仅 ${length} 字正文` };
        return { status: 'fail', evidence: `原始 HTML 仅 ${length} 字正文，正文依赖脚本渲染` };
      },
    },
    {
      id: 'baidu.title-description',
      weight: 1,
      title: '标题与描述完整',
      fix: '每个页面输出明确的 <title> 与 meta description；百度在页面分析阶段会提取 TDK 信息。',
      evaluate({ primary }) {
        if (!primary) return { status: 'fail', evidence: '未抓取到 HTML 入口页' };
        const hasTitle = Boolean(primary.facts.title) && primary.facts.titleLength >= 6;
        const hasDescription = [...(primary.facts.description ?? '')].length >= 30;
        if (hasTitle && hasDescription) {
          return { status: 'pass', evidence: `标题 ${primary.facts.titleLength} 字 / 描述 ${[...primary.facts.description].length} 字` };
        }
        if (hasTitle) return { status: 'warn', evidence: '有标题，但描述缺失或过短' };
        return { status: 'fail', evidence: '标题缺失或过短' };
      },
    },
    {
      id: 'baidu.mobile-friendly',
      weight: 1,
      title: '移动端视口声明',
      fix: '在 <head> 中声明 <meta name="viewport">；百度移动搜索建站规范要求页面在移动端可正常浏览。',
      evaluate({ primary }) {
        if (!primary) return { status: 'fail', evidence: '未抓取到 HTML 入口页' };
        if (primary.facts.metaViewport) return { status: 'pass', evidence: primary.facts.metaViewport.slice(0, 80) };
        return { status: 'warn', evidence: '缺少 meta viewport，移动端适配可能不完整' };
      },
    },
  ],
};

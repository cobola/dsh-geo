# 平台 profile 规划

## 设计原则

`dsh-geo` 不把所有平台混成一个“AI 标准分”。报告分为：

1. **Core**：跨平台基础抓取、索引、页面结构、重复 URL、正文和实体；
2. **Google**：Google Search / AI features 的官方可验证事项；
3. **Bing**：Bing / Copilot / grounding 的官方事项；
4. **Baidu**：百度搜索资源平台和 Baiduspider 的官方事项；
5. **Crawler controls**：OpenAI、Perplexity 等公开 crawler/robots 控制。

profile 是证据和检查边界，**不改变 Core 总分**。平台分数在报告、CLI 和看板中单独显示，并明确标注“不等于该平台的排名或引用结果”。

## 证据等级

- `official`：平台官方文档明确说明，可用于强规则；
- `advisory`：官方建议，但不是硬门槛；适合 warn；
- `experimental`：没有平台公开标准，只能作为实验观察，不进入核心分数。

禁止从“社区 GEO 经验”推导未公开的引用排序公式。

## 当前状态

| Profile | 状态 | 已有官方来源 | 当前范围 |
|---|---|---|---|
| Core | implemented | — | 通用抓取、索引、结构、实体 |
| Google | implemented | [Google AI Search guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) | Googlebot、Search 技术要求、Google 不需要的 GEO hacks 边界 |
| Bing | implemented (v0.3.0) | [Bing Webmaster Guidelines](https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a)、[robots meta](https://www.bing.com/webmasters/help/robots-meta-tags-and-attributes-that-bing-supports-5198d240)、[Sitemaps in AI search](https://blogs.bing.com/webmaster/July-2025/Keep-Content-Discoverable-with-Sitemaps-in-AI-Powered-Search) | Bingbot / BingPreview 可达性、页面级 bingbot 指令、sitemap、站长验证标识、data-nosnippet |
| Baidu | source-mapped | [百度 SEO 指南](https://ziyuan.baidu.com/college/articleinfo?id=193undefinedpage%3D1&page=6)、[抓取友好](https://ziyuan.baidu.com/college/courseinfo?id=1399) | Baiduspider、资源平台、sitemap/提交；百度 AI 引用未公开 |
| OpenAI | source-mapped | [OpenAI crawlers](https://developers.openai.com/api/docs/bots) | OAI-SearchBot 与 GPTBot 分离控制 |
| Perplexity | source-mapped | [Perplexity crawlers](https://docs.perplexity.ai/docs/resources/perplexity-crawlers) | crawler 身份、robots 与抓取可达性 |

## Bing profile 规则（已实现）

| 规则 | 权重 | 检查内容 |
|---|---|---|
| `bing.bingbot-access` | 4 | Bingbot 是否被 robots.txt 允许；BingPreview 是否被禁 |
| `bing.bingbot-directives` | 2 | 页面级 `meta name="bingbot"` 与 `X-Robots-Tag` 是否误用 noindex/nosnippet |
| `bing.sitemap` | 2 | 是否有 Bing 可用的 XML sitemap |
| `bing.webmaster-verification` | 1 | 是否存在 `msvalidate.01` 站长验证标识（可选） |
| `bing.snippet-controls` | 1 | 是否使用 Bing 支持的 `data-nosnippet` 做局部摘要控制（可选） |

源码：[lib/platforms/bing.js](../lib/platforms/bing.js)。

## 下一步实现顺序

1. 实现 Baidu Search profile（Baiduspider、robots、sitemap/提交、页面直出），不声称百度 AI 引用规则已知；
2. OpenAI / Perplexity 只做 crawler 与 robots 控制检查；
3. 把 `lib/profiles.js` 的成熟度字段同步到看板，让用户看到每个平台覆盖了什么；
4. 后续接 Search Console / Bing Webmaster / 百度平台数据时，放入独立“效果数据”模块，不混入 HTML 结构评分。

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
| Baidu | implemented (v0.5.0) | [百度搜索引擎优化指南 2.0](https://ziyuan.baidu.com/college/articleinfo?id=193)、[移动搜索建站白皮书](https://ziyuan.baidu.com/college/articleinfo?id=2315)、[资源平台提交说明](https://ziyuan.baidu.com/college/videoinfo?id=3159) | Baiduspider、robots 编码、sitemap 与根目录、抓取稳定性、正文直出、TDK、移动端视口 |
| OpenAI | implemented (v0.7.0) | [OpenAI crawlers](https://developers.openai.com/api/docs/bots) | OAI-SearchBot 与 GPTBot 分离控制、训练策略误伤搜索告警 |
| Perplexity | implemented (v0.7.0) | [Perplexity crawlers](https://docs.perplexity.ai/docs/resources/perplexity-crawlers)、[robots 遵循说明](https://www.perplexity.ai/help-center/en/articles/10354969-how-does-perplexity-follow-robots-txt) | PerplexityBot（索引）与 Perplexity-User（实时抓取）分开检查 |

## Bing profile 规则（已实现）

| 规则 | 权重 | 检查内容 |
|---|---|---|
| `bing.bingbot-access` | 4 | Bingbot 是否被 robots.txt 允许；BingPreview 是否被禁 |
| `bing.bingbot-directives` | 2 | 页面级 `meta name="bingbot"` 与 `X-Robots-Tag` 是否误用 noindex/nosnippet |
| `bing.sitemap` | 2 | 是否有 Bing 可用的 XML sitemap |
| `bing.webmaster-verification` | 1 | 是否存在 `msvalidate.01` 站长验证标识（可选） |
| `bing.snippet-controls` | 1 | 是否使用 Bing 支持的 `data-nosnippet` 做局部摘要控制（可选） |

源码：[lib/platforms/bing.js](../lib/platforms/bing.js)。

## Baidu profile 规则（已实现）

百度未公开文心一言 / 百度 AI 搜索选择引用来源的标准，因此 profile 只覆盖其公开的搜索抓取要求，并在 `limitation` 字段中写明这一点，报告与卡片都会显示。

| 规则 | 权重 | 检查内容 |
|---|---|---|
| `baidu.baiduspider-access` | 4 | Baiduspider 是否被 robots.txt 允许；Baiduspider-render 是否被禁 |
| `baidu.robots-ascii` | 1 | robots.txt 规则值是否含中文（注释不计） |
| `baidu.sitemap` | 2 | 是否有可提交的 XML sitemap |
| `baidu.sitemap-at-root` | 1 | sitemap 是否位于站点根目录 |
| `baidu.server-stability` | 2 | 抓取是否稳定返回 4xx 以下状态 |
| `baidu.server-rendered-content` | 2 | 正文是否直接输出，不依赖脚本 |
| `baidu.title-description` | 1 | TDK 中的标题与描述是否完整 |
| `baidu.mobile-friendly` | 1 | 是否声明 meta viewport |

源码：[lib/platforms/baidu.js](../lib/platforms/baidu.js)。

## OpenAI profile 规则（已实现）

| 规则 | 权重 | 检查内容 |
|---|---|---|
| `openai.searchbot-access` | 4 | `OAI-SearchBot` 是否可抓取，以及是否被显式点名 |
| `openai.searchbot-vs-training` | 2 | `OAI-SearchBot` 与 `GPTBot` 是否分开声明 |
| `openai.no-accidental-block` | 3 | 是否因封训练爬虫误伤搜索抓取 |
| `openai.content-reachable` | 2 | 原始 HTML 是否有可读正文 |

## Perplexity profile 规则（已实现）

| 规则 | 权重 | 检查内容 |
|---|---|---|
| `perplexity.bot-access` | 4 | `PerplexityBot`（索引）是否可抓取 |
| `perplexity.user-crawler` | 2 | `Perplexity-User`（实时抓取）是否被误封 |
| `perplexity.index-vs-fetch` | 2 | 索引与实时抓取的策略是否一致 |
| `perplexity.content-reachable` | 2 | 原始 HTML 是否有可读正文 |

源码：[lib/platforms/openai.js](../lib/platforms/openai.js)、[lib/platforms/perplexity.js](../lib/platforms/perplexity.js)。

## 下一步

1. 把各平台覆盖范围显示到结果卡（当前只能看到分数）；
2. 后续接 Search Console / Bing Webmaster / 百度平台数据时，放入独立“效果数据”模块，不混入 HTML 结构评分；
3. MCP server 作为生态扩展，视需求推进。

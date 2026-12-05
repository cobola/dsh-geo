# 官方文档核对表

这份文件回答一个问题：**每条规则背后是哪个平台的哪句话？**

规则只能来自平台自己的公开说明——不是第三方教程、不是行业传闻。每当读到新的官方文档，先改这里，再改规则或文案，最后跑测试。

> 最近核对：2026-12-05。来源按「一手文档优先」排序，二手分析只在标注处出现，且不作为规则依据。

## 一览

| 官方文档 | 我们对应的规则 | 结论 |
|---|---|---|
| [Google：为生成式 AI 功能优化网站](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) | 全部 SEO 基础规则 | **一致**：AI Overviews / AI Mode 没有额外要求，门槛是「已索引 + 可出 snippet」 |
| [Google：AI features and your website](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) | `disc.ai-preview-controls` | **已补齐（0.17.0）**：`nosnippet` / `data-nosnippet` / `max-snippet` 会把内容从 AI 摘要输入里移除；另有一道**站点级**开关在 Search Console，工具看不到 |
| [Google SEO 入门指南](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) | 可发现性 / 可解析性大部分规则 | **一致**：规则本来就以它为底 |
| [OpenAI Crawlers](https://developers.openai.com/api/docs/bots) | `disc.ai-crawler-policy` | **已修正**：`ChatGPT-User` 不是搜索爬虫 |
| [Anthropic：爬虫说明](https://support.claude.com/en/articles/8896518) | `disc.ai-crawler-policy` | **已修正**：补上 `Claude-SearchBot`、`Claude-User` |
| [Perplexity Crawlers](https://docs.perplexity.ai/docs/resources/perplexity-crawlers) | `disc.ai-crawler-policy` | **已修正**：`Perplexity-User` 通常不遵循 robots.txt |
| [Bing：AI Performance in Webmaster Tools](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b?topicid=9f8e7d6c) | `bing` profile 的 limitation | **边界**：引用数据在这里，我们不访问后台 |
| [Microsoft：From Discovery to Influence（AEO/GEO 指南）](https://about.ads.microsoft.com/en/blog/post/april-2026/all-in-on-ai-discovery-to-influence-in-geo-part-2) | `trust` 维度 | **方向一致**：可信度、一致性、可验证性；无可机检项 |
| [ChatGPT Business Hub](https://openai.com/index/introducing-businesses-chatgpt/) | — | **不纳入**：认领企业资料是外部商业动作，站内 HTML 证明不了 |

## Google：生成式 AI 没有「额外优化清单」

官方原文的要点（见 [AI features and your website](https://developers.google.com/search/docs/appearance/ai-features)）：

- 出现在 AI Overviews / AI Mode 的门槛是：页面已被索引、允许以 snippet 形式展示，**且站点在
  Search Console 的「生成式 AI」控件里没有被排除**（后者是站点级开关，工具读不到）；
- 没有额外要求，也没有「特殊的 AI 优化」；不需要新的机器可读文件、不需要专门的 schema；
- 限制展示的控制项会**同时限制 AI 摘要的输入**：`noindex`、`nosnippet`、`max-snippet`、`data-nosnippet`；
- AI Overviews 属于 Google Search 服务，由普通 Search 索引与 snippet 资格门控。

因此：

- 我们的规则**不发明** AI 专属要求（不要求 `llms.txt`、不要求特殊的 schema、不要求「为 AI 分块」），这与官方说法一致；
- `llms.txt` 规则保持 `skip`/可选，并在文案里写明 Google Search 不使用它。

### `Google-Extended` 的准确含义

Google-Extended 是**独立产品 token，不是爬虫**（Google 明确说过它不会跑一个独立的 Google-Extended 爬虫）：它管理的是内容是否用于「Google 搜索之外」的生成式 AI 产品——训练未来的基础模型，以及为 Gemini / Vertex AI 提供 grounding。
它**不影响** Search 与 AI Overviews，也不是排名信号（见 [Google-Extended 文档](https://developers.google.com/crawling/docs/google-extended)）。

所以 robots.txt 里拒绝 `Google-Extended` 是训练决策，不应被读成「放弃 AI 搜索可见性」。

## OpenAI：三个爬虫，三种用途

来自 [OpenAI Crawlers](https://developers.openai.com/api/docs/bots)：

| UA | 用途 | 关掉会怎样 |
|---|---|---|
| `OAI-SearchBot` | 为 ChatGPT 搜索结果抓取 | 不再出现在 ChatGPT 搜索答案里（仍可能作为导航链接出现） |
| `GPTBot` | 训练基础模型 | 内容不用于训练；与搜索可见性无关 |
| `ChatGPT-User` | 用户提问时的页面访问（非自动爬取） | **不决定**是否被搜索收录；官方说明 robots.txt 规则可能不适用 |
| `OAI-AdsBot` | 校验投放广告的落地页 | 与训练、搜索均无关 |

另外两点进入规则文案：允许两个搜索/训练爬虫时，OpenAI 可能复用一次抓取；robots.txt 改动约 **24 小时**生效。

## Anthropic：三个爬虫

来自 [Anthropic 支持文档](https://support.claude.com/en/articles/8896518)（2026-11-04 更新）：

| UA | 用途 | 关掉会怎样 |
|---|---|---|
| `ClaudeBot` | 训练 | 内容排除出训练数据集 |
| `Claude-SearchBot` | 搜索索引质量 | 官方措辞是「may reduce」，可能降低可见性与准确性 |
| `Claude-User` | 用户提问时的访问 | 可能降低「用户主动搜索」场景的可见性；**它遵循 robots.txt**，Disallow 就是官方给出的退出方式 |

补充事实：

- 支持非标准 `Crawl-delay`；
- 2026-10-30 起，Anthropic 开始识别 IETF 草案里的「不允许 AI 训练」机器可读信号；
- **用 IP 封禁来 opt-out 并不可靠**（会同时阻止它读取 robots.txt）。

最后一条对我们的意义：工具只读 robots.txt，无法验证 WAF / IP 层是否把这些 bot 挡在门外——这条写进 README 的边界。

## Perplexity：两个爬虫

来自 [Perplexity Crawlers](https://docs.perplexity.ai/docs/resources/perplexity-crawlers)：

| UA | 用途 | 关掉会怎样 |
|---|---|---|
| `PerplexityBot` | 搜索索引（不用于训练） | 不被 Perplexity 搜索引用 |
| `Perplexity-User` | 用户提问时的访问 | 官方明说「通常忽略 robots.txt」，因此 Disallow 基本无效 |

同理，OpenAI 对 `ChatGPT-User` 的措辞是「robots.txt 规则**可能**不适用」，不是「忽略」。三个 fetcher
的行为各不相同，所以工具在证据里逐个引用，不套一句统一说法。

官方还给出 WAF（Cloudflare / AWS）放行配置与 IP 段来源，并说明改动约 24 小时生效。这些是运维动作，静态 HTML 无法验证，只在文案里提示。

## Bing：引用数据在 Webmaster Tools，不在 HTML 里

[Bing AI Performance](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b?topicid=9f8e7d6c)（2026-02-10 公测）第一次给出第一方数据：哪些页面被 Copilot / Bing AI 答案 / 合作方引用、对应的 grounding 查询、引用趋势。

我们的立场不变：**这是平台后台数据，不访问、不抓取、不评分**。`bing` profile 的 limitation 已写明「引用表现去 BWT 看」。

## Microsoft：AEO/GEO 指南

[From Discovery to Influence](https://about.ads.microsoft.com/en/blog/post/april-2026/all-in-on-ai-discovery-to-influence-in-geo-part-2) 是营销与数据策略文档：三类 AI 系统、三层数据、可信度与一致性。方向与我们的 `trust` 维度一致（身份可核实、内容一致、声明可验证），但**没有新增可机检项**，不据此加规则。

## ChatGPT Business Hub

[Businesses in ChatGPT](https://openai.com/index/introducing-businesses-chatgpt/)（2026-11 公测）允许企业认领资料、管理信息。这是外部商业动作：站内 HTML 无法证明「是否已认领」，工具不检测、不评分，仅在需要时作为人工建议列出。

## 这次核对带来的修改

**规则与爬虫表（0.16.1）**

- `AI_CRAWLERS` 从 11 个增加到 13 个：补 `claude-searchbot`（search）、`claude-user`（fetcher）；
- `chatgpt-user`、`perplexity-user` 的角色从 `search` 改为 `fetcher`：它们不决定搜索收录，Perplexity-User 官方说明基本忽略 robots.txt；
- 新增 `fetcher` 角色：拦截它们只作为说明，不再计入「搜索爬虫被阻止」，避免把一个合理策略误判为缺陷；
- `disc.ai-crawler-policy` 的修复文案改为按用途给建议（保留三条搜索爬虫、训练爬虫可拒绝），并写明 24 小时生效；
- 测试补了两个方向：只拦 fetcher 判 pass；拦光三个搜索爬虫才判 fail。

**文档**

- `docs/GOOGLE.md`：补「AI 功能门槛是索引 + snippet 资格」与 snippet 控制项；
- README「已知边界」：补 WAF / IP 层不可见；
- 本文件：逐条对应到规则。

## Apple：Applebot 决定 Apple 搜索，Applebot-Extended 才是训练开关

来自 [About Applebot](https://support.apple.com/en-us/119829)：

- `Applebot` 是搜索爬虫，数据用于 Spotlight、Siri、Safari 等 Apple 搜索场景；
- `Applebot-Extended` 是 token，**不抓页面**，只决定 Apple 如何使用 Applebot 已抓到的内容训练模型，
  Apple 明确说它「不参与搜索排名」；
- Applebot 有一条特殊回退：robots.txt 没写 Applebot 但写了 Googlebot 时，Applebot 会**跟随 Googlebot 规则**。
  所以封 Googlebot 也会把站点从 Apple 搜索里拿掉——这条写进了 Googlebot 规则的证据。

## OpenAI / Anthropic / Perplexity 之外的用途未公开爬虫

`CCBot` 与 `ByteSpider` 的运营方都没有公开说明数据是否用于模型训练，`anthropic-ai` 这个 token
在 Anthropic 当前文档里已不再出现。工具把它们归为 `unspecified`：只报告站点拦了它们，**不宣称**
它们是「训练爬虫」。

## 可达性与工程卫生（0.17.0 补充）

这些检查的依据不是某一家 AI 厂商的「优化建议」，而是厂商自己公布的**控制面与运维事实**：

| 检查 | 依据 |
|---|---|
| `disc.ai-crawler-reachability` | OpenAI 建议「允许发布 IP 段的请求」，Perplexity 给出 WAF 放行配置与 `cf-mitigated` 行为；robots.txt 只声明意图，不代表边缘放行 |
| `disc.soft-404` | 抓取器按 HTTP 状态判断页面是否存在；200 的「未找到」页会被当真实页面索引 |
| `disc.host-consistency` | canonical 与 sitemap 是权威 URL 的来源；指向预览域会把权重记到临时域名上 |
| `trust.entity-id-resolves` | JSON-LD 的 `@id` 是图里的节点引用，悬空引用无法把作者/发布者关联到实体 |

判断边界：边缘探测从审计机 IP 发起，只能证明「存在针对该 UA 的规则」，不能证明真实爬虫
IP 也被拦截；soft-404 只探测一个固定路径；host 一致性只看主机名，不判断多域名策略是否合理。

## M4 做了什么（0.17.0）

`disc.ai-preview-controls`（可发现性，权重 2，根因 `ai-preview`）已经落地：

- `nosnippet` 或 `max-snippet:0`（来自 `<meta name="robots">` 或 `X-Robots-Tag`）判 fail：
  页面明确要求不展示摘要，Google 的生成式 AI 功能拿不到正文输入；
- 正文里出现 `data-nosnippet` 判 warn：局部保护敏感段落是合理的，覆盖正文主体才有问题；
- 页面本身 `noindex` 时 `skip`：先解决索引问题，展示控制不单独计分。

这仍是「声明层」判断：工具看不到 Google 是否真的因此把页面排除，只验证站点自己给出的控制项。

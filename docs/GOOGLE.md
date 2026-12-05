# Google 生成式 AI 搜索指南对照

本项目把 Google Search Central 的《[Optimizing for generative AI features on Google Search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)》当作**规范性上游指南**，但不把每条建议误写成“排名硬门槛”。该页面最后更新于 2026-07-10；复核日期：2026-12-05。

## Google 明确要求/强调的基础

| Google 指南重点 | dsh-geo 对应检查/行为 |
|---|---|
| 生成式 AI 功能建立在 Google Search 的索引、排名与质量系统之上 | `disc.indexable`、`disc.robots-not-blocking-site`、`disc.googlebot-accessible`、sitemap、canonical、HTTP 状态 |
| 页面必须满足 Search 技术要求，并能被索引、展示 snippet | 原始 HTML 状态、noindex、robots、canonical、标题/description、内链 |
| 展示控制项会**直接限制 AI 摘要的输入**：`noindex`、`nosnippet`、`max-snippet`、`data-nosnippet` | 规则检查 noindex 与标题/描述完整性；`data-nosnippet` 已采集（`dataNosnippetCount`），规则化列为候选改动 |
| 内容必须可抓取；大型/高频站点关注 crawl budget | robots、crawl-delay、限速、sitemap 覆盖、页面抓取结果 |
| 创建独特、非同质、可靠、以人为本的内容 | `cite.authority-sources`、作者/日期、数字证据、段落结构；规则只做可观察代理，不声称能判断“内容质量真相” |
| 内容按段落、章节组织，帮助读者阅读 | 标题层级、语义容器、段落/列表/表格结构 |
| 图片/视频在合适时提供高质量、相关内容 | 图片 alt 与 OpenGraph 检查；当前不做视觉质量判断 |
| JavaScript 可以被 Google 处理，但 JavaScript SEO 更复杂 | `parse.raw-content` 明确标注“非 JS 引用管线”风险；它不是 Googlebot 必然失败判断 |
| 页面体验、设备适配、延迟和主内容辨识度重要 | 当前扫描只做原始 HTML；Core Web Vitals/真实渲染列为明确边界，不伪装成已检查 |
| 减少重复内容、避免浪费抓取资源 | `parse.duplicate-metadata`、canonical、sitemap 覆盖 |
| 本地业务/电商场景使用 Business Profile、Merchant Center 和 feed | 当前通用引擎不连接这些账户；实体 schema/feed 只作为可选辅助信号 |

## Google 明确说“不需要”的东西

这些内容不能继续被当作 Google AI 的强制规则：

- **`llms.txt`/特殊 AI 文件**：Google 明确说 Search 不使用它们。dsh-geo 仍可检查它，因为它对其他 agent/工具可能有用，但现在是 `skip`/可选项，不会惩罚没有它的站点。
- **为 AI 切分内容 / chunking**：Google 说不需要把内容切成小块。`cite.snippet-ready` 只作为可摘录性参考，缺失不再硬扣分。
- **专门为 AI 重写措辞、覆盖所有长尾 query**：Google 说系统理解同义词和一般含义。dsh-geo 不检查关键词密度，也不建议制造 query 变体页。
- **不真实的外部提及**：Google 反对操纵性 mentions。dsh-geo 不做外链/提及数量库，也不把外链数量当成增长目标。
- **特殊 schema**：Google 说生成式 AI 不需要特殊 schema。结构化数据只检查语法、实体和富结果辅助价值，不把缺 schema 视为 Google AI 必然不可见。

## robots 与 AI 爬虫的解释

Google 指南的关键是：**Google Search 能抓取并索引公开内容**。因此：

- `Googlebot` / `Googlebot-Image` 的公开入口被禁止，属于高影响问题；
- `Google-Extended` 是独立产品 token，只管 **Search 之外**的生成式 AI（训练与 Gemini/Vertex grounding），**不影响** AI Overviews 与 AI Mode，也不是排名信号（[官方说明](https://developers.google.com/crawling/docs/google-extended)）；
- GPTBot、ClaudeBot、PerplexityBot 等第三方 agent 是否允许，是站点所有者的策略选择，不是 Google 规则。dsh-geo 把它们作为 `warn`/策略提示，而不是“一律失败”；
- `robots.txt` 不可访问时工具遵循 RFC 9309 的保守策略，停止抓取并给出证据；
- `--no-robots`/私网开关只用于站点所有者明确授权的本地或预发环境。

## 当前仍不是 Google Search Console 数据

`dsh-geo trend` 与 `dsh-geo diff` 读取本地 `.dsh-geo/history/`，展示的是**站点结构体检历史**，不是：

- GSC clicks/impressions；
- AI Overviews / AI Mode 的真实曝光；
- Perplexity/ChatGPT/Claude 的真实引用或排名；
- Google Search 的最终质量/排名判断。

Google 建议使用 Search Console 的 Generative AI performance report 衡量生成式 AI 功能中的可见性。未来若接入该数据，必须单独设计凭证、隐私和数据来源，不把外部平台指标混进确定性 HTML 评分。

## 结论

dsh-geo 的评分现在遵循“Google 基础 SEO 是地基，GEO hacks 不是规则”的原则：

1. 对 Google 必需/高影响的抓取、索引、Googlebot、重复 URL 和可读结构给出明确 finding；
2. 对可选的 llms.txt、feed、OpenGraph、schema、FAQ、摘要等给出辅助建议或 `skip`；
3. 不承诺分数等于 Google 排名，也不把 Google 不使用的文件包装成 Google 规则；
4. 看板展示本地修复效果，不伪造 GSC 或第三方 AI 流量数据。

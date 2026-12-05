# GEO 评分规则（geo-rubric@7）

本文件由 `scripts/gen-docs.mjs` 从 `lib/rules.js` 生成，请勿手工编辑。改规则后运行 `npm run docs`。

## 1. 总分怎么算

1. 每条规则返回一个状态：`pass`（通过）、`warn`（部分通过）、`fail`（失败）、`skip`（不适用）。
2. 规则得分系数：通过 = 1，部分通过 = 0.5，失败 = 0，不适用 = 0。
3. 维度分 = `已获得权重 ÷ 适用权重 × 100`，保留 1 位小数。`skip` 从分母中移除，避免“站点没有图片”这类无关项扣分。
4. 总分 = `Σ(维度分 × 维度权重) ÷ 100`。维度权重固定为 **可发现性 25 / 可解析性 20 / 可引用性 25 / 实体与信任 15 / 机器说明书 15**。
5. 等级：A+ ≥ 90，A ≥ 80，B ≥ 70，C ≥ 55，D ≥ 40，F < 40。

评分是 `(扫描产物, 规则表, now)` 的纯函数：不调用模型、不读系统时钟、不做随机抽样。`now` 只影响时效性检查，调用方必须显式传入（CLI 的 `--now`）才能保证跨天复现。

## 2. 规则表

改动成本与根因是工程判断，只影响修复清单的排序与分组，不参与任何评分。

共 65 条规则，分归三个支柱：SEO 30 条、AEO 16 条、GEO 19 条。支柱是同一批规则的第二个视图，不改变 Core 总分。每条规则的通过条件、证据格式与失败阈值都在 `lib/rules.js` 的 `evaluate()` 中，运行时会把证据写进报告（`findings[].evidence`），因此报告本身就能说明为什么得分。

### 可发现性（25 分）

| 规则 ID | 支柱 | 权重 | 改动成本 | 根因 | 检查项 | 修复建议 |
|---|---|---|---|---|---|---|
| `disc.robots-present` | SEO | 3 | trivial | `crawler-policy` | robots.txt 可访问 | 在站点根目录发布 robots.txt，声明 Sitemap 与 AI 爬虫策略；返回 200 且为纯文本。 |
| `disc.robots-not-blocking-site` | SEO | 4 | trivial | `crawler-policy` | robots.txt 未封禁站点 | 删掉对 Disallow: / 的全局封禁；只对确实需要保密的路径单独设置规则。 |
| `disc.ai-crawler-policy` | GEO | 3 | trivial | `crawler-policy` | AI 爬虫策略明确 | 若要被 AI 搜索检索，保持 OAI-SearchBot（ChatGPT）、Claude-SearchBot（Claude）、PerplexityBot（Perplexity）、Applebot（Spotlight/Siri/Safari）可抓取；训练用途的 GPTBot / ClaudeBot / Google-Extended / Applebot-Extended 可以单独拒绝，不影响搜索可见性。OpenAI、Perplexity 与 Google 说明 robots.txt 改动约 24 小时生效（Anthropic、Apple 未公布时间）。 |
| `disc.googlebot-accessible` | SEO | 3 | trivial | `crawler-policy` | Googlebot 可抓取 | 在 robots.txt 中允许 Googlebot 与 Googlebot-Image 抓取公开页面；这是 Google Search（包括生成式 AI 功能）的前提。 |
| `disc.ai-crawler-reachability` | GEO | 2 | moderate | `crawler-policy` | AI 搜索爬虫能实际拿到页面 | robots.txt 允许不等于能拿到：Cloudflare「Block AI Scrapers」、WAF 自定义规则或 Bot Fight Mode 会在边缘返回 403 或挑战页。查防火墙日志，按各家公布的 IP 段放行搜索爬虫（openai.com/searchbot.json、perplexity.ai/perplexitybot.json、claude.com/crawling/bots.json）。 |
| `disc.soft-404` | SEO | 2 | moderate | `http-semantics` | 不存在的 URL 返回真正的 404 | 让服务器对不存在的路径返回 404/410，而不是 200 的「未找到」页、SPA 回退或首页重定向。soft 404 会被抓取器当真实页面索引，浪费抓取预算并稀释质量信号。 |
| `disc.host-consistency` | SEO | 2 | moderate | `site-identity` | canonical 与 sitemap 使用正式域名 | canonical 与 sitemap 里只出现正式域名。预览/临时部署（*.vercel.app、*.pages.dev、*.netlify.app、localhost 等）必须 noindex，且不能被 canonical、sitemap 或内链引用；否则搜索引擎会把权重记到预览域上。 |
| `disc.sitemap-present` | SEO | 3 | trivial | `sitemap` | XML sitemap 可用 | 发布 /sitemap.xml（或 sitemap index），每个 <url> 使用最终的可索引 URL，并在 robots.txt 里声明。 |
| `disc.sitemap-declared` | SEO | 2 | trivial | `sitemap` | sitemap 已声明 | 在 robots.txt 增加 Sitemap: <绝对 URL>，或在首页 <link rel="sitemap"> / Link 响应头中声明。 |
| `disc.sitemap-covers-pages` | SEO | 2 | moderate | `sitemap` | sitemap 覆盖已抓取页面 | 把被内链或导航暴露的可索引页面全部写进 sitemap，移除已 404/重定向的旧 URL。 |
| `disc.indexable` | SEO | 3 | trivial | `crawler-policy` | 入口页可索引 | 入口页返回 200；移除 meta robots 与 X-Robots-Tag 中的 noindex/nofollow。 |
| `disc.ai-preview-controls` | GEO | 2 | trivial | `ai-preview` | AI 摘要不被展示控制挡住 | 如果希望内容进入 AI Overviews / AI Mode，正文页面不要使用 nosnippet、max-snippet:0 或整页 data-nosnippet：Google 只把「已索引且允许出 snippet」的页面当作生成式 AI 的输入。只对极少数敏感段落用 data-nosnippet 局部圈出，不要整页关闭。 |
| `disc.canonical` | SEO | 2 | trivial | `metadata` | canonical 自指且为绝对地址 | 每个页面输出 <link rel="canonical" href="https://正式域名/该页路径">，与当前 URL 完全一致（含尾斜杠策略）。 |
| `disc.internal-links` | SEO | 3 | moderate | `information-architecture` | 入口页内链充分 | 在入口页用真实 <a href> 链接导航到核心页面（≥5 个），避免只在 JavaScript 里跳转。 |
| `seo.url-structure` | SEO | 2 | architectural | `information-architecture` | URL 结构可读 | 用短、含语义词的路径；避免大写、下划线、过长 query 串与深层嵌套（超过 4 层）。 |
| `seo.hreflang` | SEO | 1 | moderate | `internationalisation` | 多语言 hreflang | 若站点有多个语言版本，用 <link rel="alternate" hreflang="..."> 标注互指；单语言站点可忽略。 |

### 可解析性（20 分）

| 规则 ID | 支柱 | 权重 | 改动成本 | 根因 | 检查项 | 修复建议 |
|---|---|---|---|---|---|---|
| `parse.title` | SEO | 3 | trivial | `metadata` | <title> 长度合适 | 为每个页面写唯一的 <title>，10–65 个字符，包含主题词与品牌名。 |
| `parse.meta-description` | SEO | 2 | trivial | `metadata` | meta description 存在且合适 | 为每个页面输出 50–170 字的 <meta name="description">，概括该页回答的问题。 |
| `parse.lang` | SEO | 1 | trivial | `metadata` | <html lang> 已声明 | 在 <html> 上声明 lang（如 lang="zh-CN"），便于检索与语言匹配。 |
| `parse.h1` | SEO | 2 | trivial | `page-structure` | 唯一且非空的主标题 | 每页保留一个 <h1> 作为主标题，用 <h2>/<h3> 组织小节。 |
| `parse.heading-order` | SEO | 2 | moderate | `page-structure` | 标题层级连续 | 按 h1 → h2 → h3 顺序组织标题，不要从 h1 直接跳到 h4；每个小节都要有 h2。 |
| `parse.semantics` | AEO | 2 | moderate | `page-structure` | 语义化正文容器 | 用 <main> 包裹正文、<article> 包裹独立内容，替代无语义的 <div> 堆叠。 |
| `parse.raw-content` | AEO | 3 | architectural | `server-render` | 无 JS 也能读到正文 | 服务端渲染或预渲染正文，保证不执行 JavaScript 的检索/引用管线也能读到 ≥600 字；Googlebot 能渲染 JS，但许多 AI 抓取器不能。 |
| `parse.pages-with-content` | AEO | 2 | architectural | `server-render` | 被抓取页面普遍含正文 | 确保列表页、详情页都在原始 HTML 中输出正文，而不是只输出加载骨架。 |
| `parse.duplicate-metadata` | SEO | 2 | moderate | `metadata` | 页面标题/描述不重复 | 为每个页面写唯一的 <title> 与 meta description；重复元数据会让检索系统难以区分页面，也浪费抓取预算。 |
| `parse.image-alt` | SEO | 2 | moderate | `media` | 图片 alt 覆盖 | 为所有内容图片补写描述性 alt；纯装饰图片使用 alt="" 并标记 role="presentation"。 |
| `parse.jsonld-syntax` | AEO | 2 | trivial | `structured-data` | JSON-LD 语法有效 | 用 schema.org 词汇输出 application/ld+json，并在发布前用校验器检查括号与逗号。 |
| `parse.link-text` | SEO | 1 | moderate | `information-architecture` | 内链锚文本有描述性 | 把“点击这里/了解更多”改成能说明目标内容的锚文本，例如“GEO 评分方法”。 |
| `seo.viewport` | SEO | 2 | trivial | `metadata` | 移动端视口声明 | 在 <head> 输出 <meta name="viewport" content="width=device-width, initial-scale=1">；缺少它会让移动端按桌面宽度渲染。 |
| `seo.image-dimensions` | SEO | 2 | moderate | `media` | 图片声明宽高 | 为 <img> 写上 width/height 或使用 aspect-ratio，避免加载时布局跳动（CLS）。 |
| `seo.image-lazy` | SEO | 1 | trivial | `media` | 首屏外图片懒加载 | 给首屏以下的图片加 loading="lazy"，首屏图不要加，避免延迟最大内容渲染。 |
| `seo.schema-fields` | SEO | 3 | trivial | `structured-data` | 结构化数据字段完整 | 按 schema.org 定义补齐必备属性：Article 要 headline/author/datePublished，Product 要 name 与 offers，Organization 要 name 与 url。 |
| `seo.schema-matches-page-type` | SEO | 2 | moderate | `structured-data` | 页面类型与结构化数据匹配 | 内容页输出 Article/BlogPosting，商品页输出 Product，问答页输出 FAQPage；类型与内容不符会被忽略。 |

### 可引用性（25 分）

| 规则 ID | 支柱 | 权重 | 改动成本 | 根因 | 检查项 | 修复建议 |
|---|---|---|---|---|---|---|
| `cite.qa-structure` | AEO | 3 | moderate | `content-shape` | 问答结构 | 把用户真实提问写成 h2/h3，并用 FAQPage/HowTo 结构化数据标注问答对。 |
| `cite.summary` | AEO | 2 | moderate | `content-shape` | 摘要 / TL;DR 区块 | 在正文开头加一段 2–4 句的摘要（class="summary" 或 TL;DR），让引用者能直接取用。 |
| `cite.numeric-evidence` | GEO | 3 | moderate | `content-shape` | 可验证的数字证据 | 补充带单位的具体数字（百分比、耗时、样本量、版本号、日期），避免只有形容词。 |
| `cite.authority-sources` | GEO | 2 | moderate | `content-shape` | 引用权威来源 | 在关键论断处链接一手来源（标准文档、官方文档、论文、政府/教育站点），并保持链接可访问。 |
| `cite.freshness` | GEO | 3 | trivial | `metadata` | 内容时效可判定 | 输出 datePublished/dateModified（JSON-LD 或 <time datetime>），并在正文中显示“最后更新日期”。 |
| `cite.author` | GEO | 2 | trivial | `metadata` | 作者署名可识别 | 在页面与 Article schema 中给出作者姓名、简介与主页；匿名内容很难被引用。 |
| `cite.anchors` | AEO | 2 | trivial | `page-structure` | 章节可锚点引用 | 给每个 h2/h3 加语义化 id（如 id="geo-score"），方便引用到具体小节。 |
| `cite.structure` | AEO | 3 | moderate | `content-shape` | 结构化排版与短段落 | 用表格、有序列表承载对比与步骤，段落控制在 120 词以内，便于模型截取。 |
| `cite.snippet-ready` | AEO | 3 | moderate | `content-shape` | 小节答案可直接摘录 | 每个 h2 下紧跟 30–140 词的直接回答，再展开细节；避免先铺垫后给结论。 |
| `aeo.answer-first` | AEO | 3 | moderate | `content-shape` | 正文开头给出直接答案 | 在第一个 h1 之后紧跟一段 2–4 句的直接回答，再展开解释；语音助手与摘要更依赖开头的自足段落。 |
| `aeo.question-density` | AEO | 2 | moderate | `content-shape` | 问句式标题覆盖 | 用用户真实的提问作为 h2/h3（“怎么…”“为什么…”“是否…”），一段回答一个问题。 |
| `aeo.definition-list` | AEO | 1 | moderate | `content-shape` | 术语与要点可抽取 | 用 <dl>/<table>/<ul> 承载定义、对比与步骤；纯段落堆叠不易被答案引擎抽成条目。 |

### 实体与信任（15 分）

| 规则 ID | 支柱 | 权重 | 改动成本 | 根因 | 检查项 | 修复建议 |
|---|---|---|---|---|---|---|
| `trust.https` | SEO | 3 | trivial | `transport` | 全站 HTTPS | 启用 HTTPS，把 HTTP 301 到 HTTPS，并提交 HSTS。 |
| `trust.org-schema` | AEO | 3 | trivial | `structured-data` | 组织实体 schema | 用 Organization/LocalBusiness JSON-LD 声明 name、url、logo、sameAs，帮助实体消歧与富结果；Google 表示生成式 AI 不要求特殊 schema。 |
| `trust.contact` | AEO | 2 | moderate | `site-identity` | 联系方式可找到 | 提供 /contact 页面、mailto: 或 schema contactPoint，并保持信息与实体注册一致。 |
| `trust.about` | AEO | 2 | moderate | `site-identity` | About 页面可核实身份 | 提供 /about 页面，写明团队、公司主体、所在地与联系方式。 |
| `trust.security-headers` | SEO | 2 | trivial | `transport` | 基础安全响应头 | 至少配置 HSTS（HTTPS）、Content-Security-Policy、X-Content-Type-Options: nosniff、Referrer-Policy。 |
| `trust.privacy` | AEO | 1 | moderate | `site-identity` | 隐私政策可达 | 添加隐私政策页面并从页脚链接，说明数据用途与联系方式。 |
| `trust.sameas` | GEO | 2 | trivial | `site-identity` | 外部身份背书 | 在 Organization sameAs 或 <link rel="me"> 中列出官方 GitHub、LinkedIn、X、维基数据等主页。 |
| `trust.entity-id-single` | GEO | 2 | trivial | `entity-graph` | 一个实体只有一个 canonical @id | 同一个实体（Organization 或 Person）在全站只保留一个绝对 @id，例如 https://example.com/#organization；其他页面用 {"@id": "..."} 引用它，不要重新声明一个不同的 @id，否则搜索引擎会看到两个各自残缺的实体。 |
| `trust.entity-type-clash` | GEO | 2 | trivial | `entity-graph` | @id 不承载互斥的实体类型 | Organization 与 Person 必须使用不同 @id（如 #organization 与 #person）。公司和个人共用一个 @id，等于让搜索引擎把两个实体压成一个，创始人会从图谱里消失。 |
| `trust.sameas-hygiene` | GEO | 2 | trivial | `entity-graph` | sameAs 只放实体档案 | sameAs 只列“就是你本人或本公司”的权威档案页（LinkedIn、GitHub 账号、X、Wikidata、Crunchbase…）。论文 DOI、PyPI/npm 包、GitHub 仓库是作品，应放到 ScholarlyArticle / SoftwareSourceCode / Dataset 节点，用 author 或 creator 指向实体的 @id。 |
| `trust.entity-name-visible` | GEO | 1 | moderate | `entity-graph` | 实体名称在页面上可见 | 让 JSON-LD 里的 name 与页面上展示的品牌名一致，并确保品牌名出现在 title、H1 或首段。最常见的原因是 schema 从别的站复制过来，声明了一个页面上根本不存在的实体名。 |
| `trust.entity-id-resolves` | GEO | 2 | trivial | `entity-graph` | 内部 @id 引用都能解析到实体节点 | JSON-LD 里的 {"@id": "…"} 必须指向站点图谱里真实存在的节点。悬空的 publisher/founder 引用会让搜索引擎无法把作者、发布者、母公司关联到实体；要么声明该节点，要么改成内联对象。 |

### 机器说明书（15 分）

| 规则 ID | 支柱 | 权重 | 改动成本 | 根因 | 检查项 | 修复建议 |
|---|---|---|---|---|---|---|
| `geo.agent-tools` | GEO | 2 | architectural | `agent-integration` | 可选：WebMCP agent 工具声明 | 可选能力：若希望 agent 直接调用站内功能，给 <form> 加 toolname/tooldescription（W3C WebMCP 草案）；普通内容站不需要。 |
| `manifest.llms-txt` | GEO | 2 | trivial | `machine-manifest` | llms.txt（可选，非 Google 必需） | 可选：若需要服务非 Google 的 agent/工具，可发布 llms.txt（# 标题 + ## 分节 + Markdown 链接）。Google Search 明确不使用 llms.txt，不要把它当作 Google 排名手段。 |
| `manifest.llms-structure` | GEO | 1 | trivial | `machine-manifest` | llms.txt 结构完整（可选） | 若提供 llms.txt，至少包含 2 个 ## 分节和 3 个指向正文的 Markdown 链接。注意：Google Search 不使用该文件。 |
| `manifest.structured-breadth` | GEO | 2 | moderate | `structured-data` | schema.org 类型覆盖面（富结果） | 按页面类型输出 schema（Organization/WebSite、Article、FAQPage、BreadcrumbList），用于富结果与实体消歧。Google 明确表示生成式 AI 不需要特殊 schema。 |
| `manifest.og-cards` | SEO | 1 | trivial | `metadata` | OpenGraph / 分享卡片 | 为每个页面输出 og:title、og:description、og:image（1200×630）与 og:url。 |
| `manifest.feed` | SEO | 1 | moderate | `machine-manifest` | 内容 feed（可选） | 发布 RSS/Atom feed，并用 <link rel="alternate" type="application/rss+xml"> 暴露；它服务于订阅与分发，不是 Google AI 的要求。 |
| `manifest.link-hints` | GEO | 1 | moderate | `machine-manifest` | HTTP Link / Markdown 入口提示（可选） | 可选：在响应头加 Link: </llms.txt>; rel="llms"，或提供 text/markdown alternate。Google Search 不使用这些提示。 |
| `manifest.entity-id` | GEO | 1 | trivial | `structured-data` | 实体 @id 稳定 | 给 Organization/WebSite 分配稳定的 @id（如 https://example.com/#organization），所有页面复用同一 @id。 |

## 3. fixture 与基线分数

每个 fixture 在固定参考时间 `2026-06-15T00:00:00Z` 下的基线分数由 `test/fixtures.test.js` 锁定：

| fixture | 总分 | 等级 | 页数 | 说明 |
|---|---|---|---|---|
| `good-static` | 100.0 | A+ | 5 | 五维全部通过，用来证明满分可达 |
| `bad-spa` | 35.1 | F | 1 | 正文只在 JavaScript 里，抓取器看到空壳 |
| `bad-robots` | 77.2 | B | 5 | 内容可读；第三方 AI 爬虫封禁提示 warn，但 Googlebot 可抓取 |
| `bad-entity` | 94.7 | A+ | 5 | 结构完好，只有实体图错误：@id 分裂、类型冲突、sameAs 混入作品、声明了页面上不存在的名字 |
| `bad-preview` | 98.6 | A+ | 5 | 结构完好，但入口页 nosnippet + max-snippet:0 + data-nosnippet：自愿退出 AI 摘要 |

任何规则或 fixture 的改动都会让这些数字变化，测试会立即失败。要更新基线，必须先确认改动是**有意的**，再同时修改 fixture 与测试中的期望值。

## 4. 扫描产物的边界

- 只读取原始 HTML，不渲染、不执行 JavaScript，因此规则看到的是检索管线看到的同一份内容。
- 抓取上限：默认 6 个页面、单响应 1.5 MB、单请求 10 秒（含整体截止时间）、同主机 250 ms 间隔；HTML 解析深度上限 256 层。
- robots.txt 默认对每一个请求生效，包括 `/llms.txt`、sitemap 和**每一次重定向跳转**。被拒绝的跳转不会被请求；入口被拒绝时扫描停止并标记 `blockedByRobots`。robots.txt 返回 5xx 或无法访问时按 RFC 9309 视为禁止抓取（可用 `--no-robots` 显式绕过）；空 200 视为全站允许。
- 跨站重定向被拒绝（`FETCH_CROSS_SITE_REDIRECT`），只允许同站点升级：`http → https`、裸域 → `www`。接受同站点跳转时会先重新加载目标源的 robots.txt，再继续抓取。
- 目标地址必须是公网 http(s)：拒绝回环、私网、链路本地、CGNAT、NAT64、6to4、Teredo、元数据地址；域名解析后钉在校验过的 IP 上，每个重定向跳转重新校验。请求走直连，不使用环境代理，避免代理代替我们解析/连接而绕过校验。
- 扫描引擎只返回 JSON 产物，本身不写文件。工具层（`geo_scan` / `geo_fix_plan`）与 CLI 的 `--save` 会把产物写入会话工作区的 `<cwd>/.dsh-geo/`：`latest.json`、`history/`、`report.md`、`fix-plan.md/.json`。路径被限制在 `.dsh-geo/` 内，越界会直接拒绝。

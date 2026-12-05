# Changelog

## 0.17.0 — M4 + M5「AI 真的能进来」

### Added

- `disc.ai-preview-controls`（可发现性，权重 2，根因 `ai-preview`）：检查站点是否用
  `nosnippet`、`max-snippet:0`、`data-nosnippet` 把自己挡在 AI 摘要之外。
  Google 官方说明生成式 AI 功能的门槛是「已索引 + 允许出 snippet」（
  [AI features and your website](https://developers.google.com/search/docs/appearance/ai-features)），
  而展示控制项会直接限制 AI 摘要的输入。
  - `nosnippet` / `max-snippet:0`（meta robots 或 `X-Robots-Tag`）→ fail；
  - 正文出现 `data-nosnippet` → warn（局部保护敏感段落是合理的）；
  - 页面 `noindex` → skip，交给 `disc.indexable` 先处理索引问题。
- `bad-preview` fixture：在 `good-static` 上只加两处改动（robots meta 与一处 data-nosnippet），
  用来证明该规则独立生效、其余规则不受影响。
- `docs/OFFICIAL-GUIDANCE.md` 记录规则与官方文档的对应关系。

### Added

- `disc.ai-crawler-reachability`（可发现性，权重 2）：robots.txt 允许不等于拿得到。扫描会用
  `OAI-SearchBot`、`Claude-SearchBot`、`PerplexityBot`、`Applebot` 的 UA 各请求一次入口页
  （不跟随重定向），识别 403/429/503 与 `cf-mitigated`/人机验证页。审计机 IP 不等于真实爬虫 IP，
  因此硬拦截判 fail、挑战页判 warn，证据都带这句限定。
- `disc.soft-404`（可发现性，权重 2）：请求一个固定不存在的路径，区分真 404/410、200 的
  「未找到」页（soft 404，判 fail）、SPA 回退（warn）与重定向合并（warn）。
- `disc.host-consistency`（可发现性，权重 2）：canonical 与 sitemap 里出现预览/临时域名
  （`*.vercel.app`、`*.pages.dev`、localhost 等）判 fail，与入口域名不同判 warn。本地/回环审计跳过。
- `trust.entity-id-resolves`（实体与信任，权重 2）：`{"@id": "…"}` 引用必须解析到站点图谱里的
  节点；指向不存在节点的 `publisher`/`founder` 引用判 fail。
- 扫描产物新增 `probes`（每个 UA 的状态、是否挑战、是否被 robots 跳过）与 `soft404`
  （状态与类型）；llms.txt 事实补充大小、H1 数量、Content-Type。
- `manifest.llms-structure` 加深：>15 KB、多个 H1、错误的 Content-Type 都会给出具体警告。

### Fixed

- 按官方文档复核爬虫表（13 → 14 个）：
  - 补 `Applebot`（Apple 搜索，Spotlight/Siri/Safari）；`Applebot-Extended` 仍是训练 token；
  - `Claude-User` 的说明纠正为「遵循 robots.txt，Disallow 是官方退出方式」——此前和
    `Perplexity-User` 共用「通常不遵循」的说法，是错的；
  - `ChatGPT-User` 的措辞改为官方的「robots.txt 规则**可能**不适用」，不再说成「忽略」；
  - `CCBot`、`ByteSpider`、旧 token `anthropic-ai` 归为 `unspecified`：运营方未公开用途或已不再
    文档化，工具只报告、不宣称它们是训练爬虫；
  - 「约 24 小时生效」限定为 OpenAI / Perplexity / Google（Anthropic、Apple 未公布时间）。
- 修复 `*` 组回退：站点没点名某个爬虫时，此前一律当作「可达」，即使 `*` 组是 `Disallow: /`。
  现在按 `isAllowed` 计算**有效访问**，`*` 封全站时未点名的搜索爬虫会被正确判为被阻止。
- 修复 robots `none` 指令：`none` 是 `noindex, nofollow` 的官方简写，此前既没被判为不可索引，
  也没让展示控制规则跳过。
- Googlebot 规则补一条证据：Applebot 未单独声明时跟随 Googlebot 规则，封 Googlebot 会连带
  影响 Apple 搜索。

### Changed

- 规则总数 61 → 65，rubric 升到 `geo-rubric@7`；新增权重分布在可发现性与实体与信任维度，
  fixture 基线分数随之更新（`bad-spa` 33.4 → 35.1、`bad-robots` 76.4 → 77.2、
  `bad-entity` 95.6 → 94.7，后者同时新增一条悬空 @id 失败）。

### Notes

- 判定仍在「声明层」：工具无法确认 Google 是否真的因此排除页面，只验证站点声明的控制项。
- 边缘探测每次扫描固定多 5 个请求（4 个 UA + 1 个 soft-404 路径），受同一限速约束；
  `dsh-geo scan --no-edge-probes` 可关闭这 5 个请求；
  探测结果来自审计机 IP，真实爬虫 IP 是否被放行需查防火墙日志。

## 0.16.1 — 修复：按官方文档校正 AI 爬虫分类

### Fixed

- 按 OpenAI、Anthropic、Perplexity 的官方爬虫文档重校 `AI_CRAWLERS`（11 → 13 个）：
  - 补 `Claude-SearchBot`（搜索索引）与 `Claude-User`（用户触发访问）——此前完全漏检；
  - `ChatGPT-User`、`Perplexity-User` 从「搜索爬虫」改为「用户触发型 fetcher」：官方说明它们
    不决定搜索收录，Perplexity-User 通常忽略 robots.txt。此前拦这两个会被算进「搜索爬虫被阻止」，
    把一个合理策略误判成缺陷；
  - 新增 `fetcher` 角色：拦截只作为说明，不参与搜索可见性判定。
- `disc.ai-crawler-policy` 的修复建议改为按用途给出：保留 OAI-SearchBot / Claude-SearchBot /
  PerplexityBot 可抓取；训练爬虫可单独拒绝；robots.txt 改动约 24 小时生效。
- Bing / OpenAI / Perplexity 平台 profile 的 limitation 补上官方口径：Bing 的引用数据在
  Webmaster Tools 的 AI Performance 报告（不访问后台）；ChatGPT-User 不决定收录；
  Perplexity-User 基本忽略 robots.txt。

### Docs

- 新增 [docs/OFFICIAL-GUIDANCE.md](docs/OFFICIAL-GUIDANCE.md)：8 份官方文档与规则的对照表，
  记录「Google 说 AI 功能没有额外要求」「Google-Extended 不影响 AI Overviews」
  「nosnippet 会限制 AI 摘要输入」等结论及来源。
- `docs/GOOGLE.md` 补 AI 功能门槛与展示控制项；README 边界补「只读 robots.txt，
  看不到 WAF/CDN 层拦截」。

### Notes

- 分数只在站点拦截了 `ChatGPT-User` / `Perplexity-User` / `Claude-User` 时可能变化
  （从误判扣分变为不扣分），其他站点分数不变。
- 候选改动：`disc.ai-preview-controls`（用 `data-nosnippet` / `max-snippet` 判断站点是否把自己
  挡在 AI 摘要之外），属于新增规则，留给下一个里程碑。

## 0.16.0 — M3「实体图：从『有没有声明』到『声明对不对』」

### Added

- 新增实体图检查（`trust` 维度，共 7 分权重，根因 `entity-graph`），弥补「只查有没有
  Organization schema」的空洞：
  - `trust.entity-id-single`：同一实体（按名称判断）全站只能有一个绝对 `@id`，两个就是
    实体分裂；
  - `trust.entity-type-clash`：一个 `@id` 只能承载一种实体类型，公司和个人共用一个
    `@id` 会让搜索引擎把两个实体压成一个；
  - `trust.sameas-hygiene`：`sameAs` 只列实体档案页；GitHub 仓库、论文 DOI、PyPI/npm 包
    是作品，属 `ScholarlyArticle` / `SoftwareSourceCode`，出现在 `sameAs` 里判 fail 并给出
    正确写法；
  - `trust.entity-name-visible`：JSON-LD 里的 `name` 必须出现在声明页的 title、H1 或正文，
    抄来的 schema 会在这里露馅。
- JSON-LD 抽取现在也覆盖内联的 `author` / `publisher` / `founder` 等实体属性，否则内联声明
  的实体对检查不可见。
- 新增 `bad-entity` fixture：五个维度结构完好，只有实体图错误，用来证明四条规则各自独立
  生效、且没有把别的原因算进来。

### Changed

- 规则总数 56 → 60，rubric 升到 `geo-rubric@5`；新增权重全部落在 `trust` 维度
  （15 → 22），因此该维度分数会比旧版本略低，这是分母变大而不是站点变差。

### Notes

- 边界不变：不查询 Google Knowledge Graph / Wikidata，也不检查第三方档案是否反向链接你。
  工具只验证**你自己的声明**是否前后一致，README「已知边界」已写明。
- 同一个 fixture、同一 `--now`、同一版本，输出仍逐字节一致。

## 0.15.1 — 修复：清单顺序与分数对不上，跨版本对比不说原因

### Fixed

- 修复清单改为按「改完这条，总分大约涨几分」从大到小排序。0.15.0 把「一次改动能清几条」
  当成收益，条数不等于分：于是一条 +1.3 分的元数据修订排在三条 +7.5 分的失败项前面，
  而 CLI 一直标着「按影响力排序」。现在影响力直接用总分点数表示，列表和分数能互相核对。
- 每条修复都印出「改完约 +N 分」；修复清单的根因表增加「改完总分合计」一列。
- 报告和工具输出打印两个版本号：`规则 geo-rubric@N`（决定分数）与 `排序 sort@N`（只决定顺序）。
  同一站点两次扫描给出不同清单时，这是唯一可能的原因，现在它是可见的。
- 两次扫描的规则或评分器版本不同时，`diff`、`geo_fix_plan` 和 CI 基线检查都会明说
  「分数不能直接比较」，不再把工具升级算成站点变化；只有排序版本不同时，说明「顺序会变、
  分数不受影响」。CI 基线版本不符时跳过回归判断，并在摘要里写明原因。

### Notes

- 分数、评级、规则条目都没有变；变的只是清单顺序，以及为什么是这个顺序。
- 0.15.0 写的排序规则（条数优先）有误，本次修正；`sort@2` 标记这次变更。

## 0.15.0 — M2「看完分数知道先改什么、改完能证明改对了」

### Added

- Every rule declares `effort` (`trivial` / `moderate` / `architectural`) and
  `rootCause`. Both are engineering judgement and are used **only** to order and
  group the repair list — they never enter any score.
- `geo_fix_plan` groups failures by root cause, so a report can say "one change
  clears these eight findings", and orders groups by findings-per-unit-of-effort
  before measured impact.
- `docs/WORKFLOW.md`: a complete「change → rescan → verify」walkthrough, including
  the pitfalls that make two runs incomparable.

### Fixed

- AI crawler policy is judged by what each crawler is for. A robots.txt that
  blocks training crawlers while leaving search crawlers reachable is a normal
  content decision, not a visibility defect; blocking search crawlers is what
  actually removes a site from AI answers. Found on a real site whose rules
  blocked seven training crawlers and left four search crawlers open, which the
  previous rule scored as a mistake.
- A footer link labelled "Privacy Policy" that points at `#` or at the home page
  is reported as a dead link, instead of "no privacy policy link" — the site does
  claim a policy exists.
- Entry-page counts say so (`入口页 0/64`), so they are no longer read as
  site-wide totals.
- `summarizeReport` keeps `scored`, `ruleCount` and `effort`, and the model-facing
  text prints "not evaluated (excluded from the total)" instead of a `0` that
  looks like a measured failure.
- A missing `robots.txt` now carries a note that high platform scores mean
  nothing was blocked, not that the site is optimised.

### Notes

- The repair list is now ordered cheap-first within a group. Scores, findings and
  grading are unchanged, and `--now` still makes runs byte-comparable.
- The score report and the fix plan share one ordering (`rules.js`
  `orderActions`), so the plan can no longer contradict the summary beside it.


## 0.14.0 — M1「陌生人装上，问一句，拿到可信的答案」

This is the first release under the milestone policy in MILESTONES.md. Earlier
0.x versions shipped one feature each; that is no longer how versions are cut.

### Added

- `MILESTONES.md`: milestone definitions, what qualifies as one, and the rule
  that a tag and an npm publish require a maintainer's explicit go-ahead.
- Site resolution from the project: `package.json` `dshGeo.site`, `.dsh-geo/site.json`,
  Nginx `server_name`, Caddy site address, `CNAME`, then package metadata.
- Confidence grading. A declaration or a deployment fact is `high`; package
  metadata is `low` and the tool stops to ask instead of auditing a guess.
- `rememberSiteUrl`: once the site is known it is written to `package.json` as
  `dshGeo.site` (or `.dsh-geo/site.json` when there is no manifest), so the next
  question needs no URL.
- README: what to ask first, how to read a score, where reports land, and how to
  reach the private-target switch.

### Changed

- The audit tools no longer require a URL.
- Tool descriptions now match user phrasing in both languages and instruct the
  model to reply in the user's language.
- A project that publishes no website is a stated outcome, not a failure to
  guess: the tool says so and stops.

### Fixed

- A `package.json` homepage pointing at a code host is no longer treated as the
  site.
- Card layout: labels no longer truncate, and the bar/score columns keep their
  proportions.

### Removed

- Stale version numbers in README (were pinned at 0.2.0, eleven releases behind).


## 0.13.0 - 2026-11-29

### Changed

- The audit tools no longer require a URL. When a user asks "how does my site
  score", the site is resolved from the workspace (`.dsh-geo/site.json`,
  `package.json` homepage or repository, `CNAME`) and the source is reported in
  the result.
- When nothing resolves, the tools fail with an instruction to ask the user
  which site to audit. There is deliberately no fallback site: crawling a third
  party is not a neutral default.
- Tool descriptions now lead with the user questions the tools answer (readiness
  score, why AI cannot find the site, what to fix first) rather than with the
  mechanism, and drop the stale "45 checks" and old settings name.

### Fixed

- A `package.json` homepage pointing at a code host is no longer treated as the
  site. A GitHub repository instead derives its Pages URL; other code hosts
  resolve to nothing rather than to a wrong target.


## 0.12.0 - 2026-11-29

### Removed

- Delete `lib/profiles.js` and its test. It was the original platform evidence
  registry, superseded by `lib/platforms/*`; no production code imported it.
- Stop writing `.dsh-geo/dashboard.json`. It duplicated state already held in
  `history/`, and nothing read it after the dashboard page left Settings.
- Drop the unused `sessions` and `remote.workspaceFiles` injections from the
  client half: it no longer lists sessions or reads workspace files.

### Features

- Add `dsh-geo trend`, which derives the score trend from `history/` instead of
  a separately maintained file. Exits 4 when there is no history.


## 0.11.0 - 2026-11-29

### Features

- Add schema.org completeness checking: every typed entity is compared against
  the properties its type actually needs (`Article` needs headline/author/
  datePublished, `Product` needs name/offers, …), and the gap is named.
- Add page-type/schema matching. The inference uses observable signals only
  (URL path, cart copy, FAQ entities) and is reported as a warning, never a hard
  failure, because inference can be wrong.
- Add an optional WebMCP check (W3C Web Machine Learning CG draft): forms
  declaring `toolname`/`tooldescription` are recognised. Plain search forms
  report `skip`, not a defect.
- Rubric is now 56 checks: SEO 28, AEO 16, GEO 12.

### Notes

- Google rich-result membership is encoded separately from schema.org
  requirements, so the audit never implies a rich result it cannot verify.


## 0.10.0 - 2026-11-29

### Features

- Add the SEO / AEO / GEO pillar view. Every rule now declares one pillar, and
  the pillar scores appear in the CLI, audit report, tool result and in-chat card.
  Pillars are a second view over the same findings: they never change the Core
  total.
- Add eight checks: viewport declaration, image dimensions, lazy loading, URL
  structure, hreflang (SEO); answer-first opening, question-heading density and
  extractable term blocks (AEO).
- Rubric is now 53 checks: SEO 26, AEO 16, GEO 11.

### Notes

- `seo.hreflang` reports `skip` on single-language sites instead of penalising
  them.


## 0.9.0 - 2026-11-29

### Features

- Add `generate-llms` and `generate-faq` (CLI) plus `geo_generate_llms` and
  `geo_generate_faq` (MCP): build an llms.txt and FAQPage JSON-LD from the pages
  that were actually crawled.
- Section extraction now groups each heading with the prose and lists that
  follow it, which both generators read.

### Fixes

- The content container is now the largest `<article>`/`<main>` rather than the
  first one. A decorative card placed before the real content used to make a
  content-rich page look like a JavaScript shell (journal123.com scored 79.3
  instead of 71.9 after this fix, because the false "content depends on
  JavaScript" finding disappeared).

### Boundaries

- Both generators only extract: llms.txt sections come from real headings and
  anchors, FAQ answers are each section's own prose, and a missing meta
  description is stated rather than invented.
- A site with no question-shaped heading that has a real answer yields no FAQ
  document (exit code 4) instead of a fabricated one.
- Both outputs state that Google Search does not use llms.txt, and that Google
  restricted FAQ rich results to authoritative government and health sites in
  August 2023.


## 0.8.0 - 2026-11-29

### Features

- Add a zero-dependency MCP server (`dsh-geo mcp`, plus the `dsh-geo-mcp`
  binary) exposing `geo_scan`, `geo_fix_plan` and `geo_history` over stdio
  JSON-RPC, so MCP clients such as Cursor and Claude Code can audit a workspace
  directly.
- `geo_scan` over MCP persists reports by default, since the usual next call is
  `geo_fix_plan`, which reads the saved audit.

### Design notes

- The stdio transport is implemented directly rather than through the official
  SDK: the protocol surface used here is small, and the SDK brings ~6 MB plus
  express, hono and ajv, which conflicts with the project's auditable,
  minimal-dependency stance.
- Tool failures return `isError: true` results rather than protocol errors, so a
  model can read the reason and decide what to do next.


## 0.7.0 - 2026-11-29

### Features

- Add the OpenAI profile: `OAI-SearchBot` (search) and `GPTBot` (training) are
  checked separately, including a warning when a training-block also removes the
  site from search.
- Add the Perplexity profile: `PerplexityBot` (index) and `Perplexity-User`
  (live fetch) are checked separately, with an explicit result for the
  index-only trade-off.
- Record per-crawler robots facts (`crawlers`) in the scan artifact.

### Fixtures

- The good fixture now declares `OAI-SearchBot` and `Perplexity-User` so it
  demonstrates the separate search/training and index/fetch declarations.


## 0.6.0 - 2026-11-29

### Features

- Add `dsh-geo ci` and a bundled GitHub composite action: audit a site, compare
  it with a baseline committed in the repository, and fail the job when the
  score drops or a previously passing rule regresses.
- Emit a Markdown summary for `$GITHUB_STEP_SUMMARY`, a machine-readable JSON
  report, and optional human-readable report.
- Add example workflows for the audit job and for creating the baseline.

### Fixes

- A baseline file describing another site is reported as `different-site` and is
  never overwritten by the current run; a new baseline is written only when no
  baseline was supplied.

### Documentation

- State the readiness-versus-results boundary at the top of the README: the score
  describes crawlable structure, not rankings, traffic or AI citations.


## 0.5.0 - 2026-11-29

### Features

- Add the Baidu Search platform profile: Baiduspider and Baiduspider-render
  reachability, robots.txt encoding, XML sitemap presence and root placement,
  crawl stability, server-rendered body content, TDK completeness and mobile
  viewport. Baidu has not published how 文心一言 or 百度 AI 搜索 choose cited
  pages, so the profile states that limitation and never claims to model it.
- Platform profiles now carry their `limitation` text into the report payload.


## 0.4.0 - 2026-11-29

### Changed

- Audit results now appear as a card in the transcript, under the tool call that
  produced them: score, five dimensions, platform reference scores and the top
  fixes, plus the delta against the previous scan.
- `geo_scan` and `geo_fix_plan` publish a bounded `presentationMeta` payload, so
  the card renders structured facts instead of parsing model-facing prose.
- The Settings panel now holds configuration only. The dashboard page it used to
  contain was removed along with its cross-session site guessing.
- Plugin and Settings labels use the brand name `dsh-geo` instead of a
  translated product name.


## 0.3.1 - 2026-11-29

### Fixes

- The visibility dashboard now names the audited site in its header, so it is
  clear which site the score, trend and platform results belong to.
- The settings panel states that it configures scan behaviour only and is not
  tied to any site.

### Tests

- Panel tests now render the dashboard component in loading, empty, error and
  ready states, and assert the audited site URL is displayed.


## 0.2.0 - 2026-11-29

- Published as the scoped npm package `@cobola/dsh-geo` (the unscoped `dsh-geo` name was refused by npm for being too similar to `d3-geo`).

### Features

- Add DSH `geo_scan` and `geo_fix_plan` tools.
- Add local `.dsh-geo/` reports, bounded history, scan diffs, and fix plans.
- Add the Website Visibility Audit settings section and the Visibility Dashboard.
- Add CLI commands for `scan`, `fix-plan`, `history`, and `diff`.
- Add CI threshold support with `--fail-under`.
- Add Google-aligned Core and Google evidence boundaries, with source-mapped
  Bing, Baidu, OpenAI, and Perplexity profile planning.

### Security

- Add SSRF protection, DNS/IP validation, direct connections, metadata blocking,
  redirect validation, robots.txt enforcement, rate limits, size limits, and
  workspace-local report writes.

### Documentation

- Add Apache-2.0 licensing, security policy, contribution guide, CI guide,
  Google guidance mapping, and platform profile boundaries.
- Rewrite product copy around a read-only, reproducible website visibility audit.

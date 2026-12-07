# dsh-geo

**让网站更容易被搜索系统发现、理解和引用。**

> Apache-2.0 开源项目 · [最新版本看 badge](https://www.npmjs.com/package/@cobola/dsh-geo) · 不上传站点内容

[![npm](https://img.shields.io/npm/v/@cobola/dsh-geo)](https://www.npmjs.com/package/@cobola/dsh-geo)
[![license](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![GitHub release](https://img.shields.io/github/v/release/cobola/dsh-geo)](https://github.com/cobola/dsh-geo/releases)

[English](README.md)

`dsh-geo` 是一个只读、可复现的网站 GEO/SEO 结构体检工具：它读取网站实际返回的 HTML、robots.txt、sitemap 和结构化数据，找出影响可见性的具体问题，生成可以直接执行的修复清单，并在修改后用同一套规则复查结果。

> **它衡量的是 readiness，不是 results。**
> 分数回答“站点的可抓取、可解析、可引用结构准备好了没有”，不回答“搜索引擎排第几”或“AI 有没有引用你”。真实曝光、点击和引用必须去 Google Search Console、Bing Webmaster、百度搜索资源平台等平台查看。任何把结构分说成排名或引用保证的说法，都不是这个工具的立场。

它适合维护官网、内容站、文档站和数据产品的产品负责人、内容负责人、SEO/GEO 顾问与开发者。工具不承诺排名，也不猜测任何平台的黑盒算法；它只报告能够从网站和公开平台文档中验证的事实。

## 修复清单怎么用

`geo_fix_plan` 不只是把失败项列出来，它回答「**先改什么**」。

排序只看一件可以核对的事：**这条改完，总分大约涨几分**（规则权重 ÷ 该维度计分权重 × 维度权重；部分通过按一半算）。清单里每条都印着这个数字，加起来能对上你现在的分数。

同样的涨幅再按两件事排先后：

1. **同分先改成本低的** —— `改几行` / `改模板或内容` / `动架构`；
2. **再让同源的失败排在一起** —— 同一个根因的条目相邻，改一次清一片。

```text
根因                                 条目   改完总分合计   内聚成本
内容形态（问答、摘要、数字、来源）      8       +9.4        改模板或内容
标题、描述与日期等元数据                4       +6.1        改几行
服务端渲染（正文是否直出）              2       +3.2        动架构
```

**成本和根因是工程判断，不参与评分。** 它们只在涨幅相同时决定先后；每条的证据与验收条件都来自实际抓取。所以分数可复现，排序也可以逐条核对。

一个常见发现：`正文不直出` 往往同时拖低可解析性、可引用性和机器说明书。清单会把它们归到同一组，告诉你「改这一处，这几条一起好」。

### 两次扫描为什么可能不一样

输出会打印两个版本号：`geo-rubric@N`（规则，决定分数）与 `sort@N`（排序，只决定清单顺序）。如果两次扫描用的版本不同，`diff` 会明说「分数不能直接比较」或「顺序会变、分数不受影响」，而不是把工具的改动算成站点的改动。

## 分数怎么读

| 等级 | 含义 | 该做什么 |
|---|---|---|
| A+（90+） | 结构基本就绪 | 处理剩下的 `partial` 项即可 |
| A / B（70–89） | 能被抓取和理解，但可引用性通常仍有明显短板 | 优先看「可引用性」维度的失败项 |
| C（55–69） | 存在会直接影响 AI 检索的结构问题 | 先修 `fail` 项，尤其是正文不直出、robots 阻断 |
| D / F（<55） | 检索或引用阶段很可能失效 | 从修复清单第 1 条开始逐条处理 |

三个容易误读的地方：

- **平台分不计入总分**。Bing / 百度 / OpenAI / Perplexity 的分数是各自单独算的参考值，它们的失败项不在 Core 总分里；
- **支柱（SEO / AEO / GEO）是同一批规则的另一种分组**，不是第二套评分。三根支柱有交叉关注点，但每条规则只归一根；
- **`partial` 按半分计**。它是「有但不完整」，不是「没有」。

## 本地或预发站点

默认只允许公网 http(s)，回环、私网、云元数据地址一律拒绝（这是防 SSRF，不是限制你）。要体检 `localhost`、`127.0.0.1` 或内网预发环境：

1. 打开 **设置 → dsh-geo**；
2. 勾选「允许本机/私网目标」；
3. 再次扫描时带上 `allow_private: true`。

云元数据地址（`169.254.169.254` 等）即使打开这个开关仍然拒绝。

## 版本与里程碑

发版按里程碑走，不是加一个功能就发一次。当前里程碑、每个版本包含什么、以及发版由谁决定，见 [MILESTONES.md](MILESTONES.md)。

```text
0.M.0   里程碑（一组完整可用的能力）
0.M.N   里程碑之后的小修（只修 bug / 文案 / 依赖）
```

## 装好第一句问什么

装完插件、重启 DSH，在**你的网站项目**里打开一个会话，直接说：

```text
我这个站的 GEO 得分怎么样？
```

它会自己找出这个项目对应哪个线上站点，然后给你一份带证据的报告。

- 项目里有 Nginx 配置、`CNAME`、或已经声明过站点 → 直接用；
- 只从 `package.json` 里找到一点线索 → **先问你确认，不会自己扫**；
- 项目根本不发布网站（是个库、CLI、插件）→ 明确告诉你没什么可扫的。

**它不会自己挑一个站点去抓。** 要扫别的站，直接给地址。

## 装好之后怎么用

不用记命令。在会话里直接问：

```text
我这个站的 GEO 得分怎么样？
我的站怎么优化才能被 AI 搜到？
为什么 AI 搜不到我们？
发版前帮我检查一下站点结构。
```

工具会自己判断这是「看我自己站点」的请求。**你不需要给 URL**，它会从工作区推断站点：

| 来源 | 说明 |
|---|---|
| `.dsh-geo/site.json` | 显式声明，优先级最高，写 `{"url": "https://example.com/"}` |
| `package.json` 的 `homepage` | 不是代码托管地址时使用 |
| `package.json` 的 `repository` | GitHub 仓库会推导出 `<owner>.github.io/<repo>/` |
| `CNAME` | GitHub Pages 自定义域名 |

推断成功时，结果里会写明**用的是哪个来源**，方便你纠正。**推断不出来时不会猜**——工具会反过来问你扫哪个站，绝不自己挑一个站点去抓。

要扫别的站，直接给地址即可：

```text
扫一下 https://某个站.com
```

> 扫描第三方站点前请确认你有授权。工具默认遵守 robots.txt、限速、限制页数，但责任在调用者。

## 现在能做什么

| 入口 | 能力 |
|---|---|
| `geo_scan`（DSH 工具） | 抓取并评分一个站点，报告写入 `.dsh-geo/`，自动与上次扫描对比；结果以卡片形式出现在该次对话里 |
| 会话内结果卡 | 模型调用 `geo_scan` / `geo_fix_plan` 后，对话中直接显示分数、五维、平台参考分与优先修复，不用另开页面 |
| `geo_fix_plan`（DSH 工具） | 把最近一次（或指定的）报告变成按「改完能涨多少分」排序的修复清单 |
| **设置 → dsh-geo**（面板） | 修改抓取页数、robots 策略、限速、超时、体积上限、报告目录、私有目标开关 |
| CLI（`dsh-geo`） | `scan` / `ci` / `mcp` / `generate-llms` / `generate-faq` / `fix-plan` / `history` / `trend` / `diff` |
| MCP server | `npx -y @cobola/dsh-geo mcp`，给 Cursor / Claude Code 等客户端直接调用 |

报告固定在会话工作区的 `.dsh-geo/` 下；报告可能包含页面正文摘录，上传 CI artifact 前请先审阅内容。

**报告写在这个项目的 `.dsh-geo/` 目录里**（点开头，默认隐藏）。想直接看：

```sh
ls .dsh-geo/           # latest.json / report.md / history/
open .dsh-geo/report.md
```

`latest.json` 是完整产物，`report.md` 是给人读的版本，`history/` 保留最近 50 次扫描供 `dsh-geo trend` 和 `diff` 使用。

```
.dsh-geo/
  latest.json                最近一次完整产物（scan + score + diff）
  history/<scannedAt>.json   每次扫描一份，保留最近 50 份（趋势也从这里读）
  report.md                  给人看的体检摘要
  fix-plan.md / fix-plan.json  最新修复清单（机器可读 + Markdown）
```

相同站点、配置、规则版本和参考时间（`--now` / 工具参数 `now`）→ 可复现的产物与分数，因此复扫结果可以归因到代码改动。

## 安装

### 在 DSH 中通过插件源安装

本仓库附带一个可直接添加的 DSH 插件索引（Discover）：

```text
https://cobola.github.io/dsh-geo/index.json
```

步骤：

1. **Plugins → Experimental plugins → Custom plugin indexes** 打开 Discover；
2. **Discover → Add index source**，粘贴上面的 URL；
3. 在 dsh-geo 卡片上点 **Install**。

这会从 npm 安装最新版 `@cobola/dsh-geo`，并注册插件 bundle。需要固定版本时写 `@cobola/dsh-geo@0.17.1` 这样的完整版本号。

### 从 npm 安装（命令行）

从 npm 安装（命令行）：

```sh
npm install -g @cobola/dsh-geo
dsh-geo --version
```

作为 DSH 插件使用，推荐从本地目录链接安装：

```sh
git clone https://github.com/cobola/dsh-geo.git
cd dsh-geo
npm install          # 安装唯一的运行时依赖 @deepseek-ai/schemastery
```

然后在 DSH 里二选一：

- **Plugins → Add plugin**，选择这个目录；
- 或用 `plugin_manager` 的 `install_bundle`，`target` 填该目录的绝对路径。

安装后：

1. 在**设置 → dsh-geo** 里确认默认值（尤其“允许本机/私网目标”，默认关闭）；
2. 新开一个会话，让 agent 跑一次 `geo_scan`；
3. 首次安装显示成功但工具没出现时，重启 DSH（替换已安装的 JS 需要重启加载新模块）。

## 最快上手：从扫描到复查

直接说目标即可，例如：

> 体检 https://journal123.com，先别改代码。

agent 会调用 `geo_scan`，得到五维结构体检分、证据和优先级最高的修复项。工具只读扫描，不修改站点。接着：

> 生成修复清单，然后按清单改代码。

agent 调用 `geo_fix_plan` 写出 `.dsh-geo/fix-plan.md`；你或现有发布流程再改模板、响应头、robots 或 schema，最后调用一次 `geo_scan`：

- 工具输出会带 `comparison`：总分变化、已修复项、回归项、仍未通过项；
- `report.md` 与 `latest.json` 同步更新；
- 回归项会被明确列出，避免“修好一处、弄坏另一处”。

`geo_scan` 的关键参数：

- `url`：入口页的绝对 http(s) URL。用户说的是「我这个站」时可以省略，工具会从工作区推断站点并说明用的是哪个来源；
- `max_pages`：本次抓取上限（1–50）；不传用面板默认值；
- `now`：ISO 时间，仅用于时效检查；**复扫时复用首次的值**可以隔离“代码改动”和“时间流逝”；
- `allow_private`：扫描本机/私网目标，**必须先在面板开启 `permitPrivateTargets`**，否则直接拒绝；
- `save`：默认 `true`；设为 `false` 只返回结果、不写 `.dsh-geo/`。

## 设置面板

**设置 → dsh-geo** 读取并写入插件 Config（volatile 字段，保存立即生效，不需要重启）：

| 字段 | 默认 | 说明 |
|---|---|---|
| 抓取页数上限 | 6 | 1–50，只影响扫描深度 |
| 遵守 robots.txt | 开 | 关闭仅适用于自有站点；每个请求、每个重定向跳转都检查 |
| 同主机请求间隔 | 250 ms | 0–60000；robots 的 Crawl-delay 只会调大（上限 5 秒） |
| 单请求超时 | 10000 ms | 单个请求的整体截止时间（含慢速正文） |
| 单响应体积上限 | 1.5 MB | 超出截断并标记 `truncated` |
| 报告目录 | `.dsh-geo` | 必须位于 `.dsh-geo/` 内，越界直接拒绝 |
| 允许本机/私网目标 | 关 | 双重开关：开启后工具调用仍需 `allow_private` |

## CLI

```sh
# 体检（不落盘）
dsh-geo scan https://journal123.com

# 体检并保存 + 与上次对比
dsh-geo scan https://journal123.com --save --now 2026-06-15T00:00:00Z

# 生成修复清单（读 .dsh-geo/latest.json）
dsh-geo fix-plan

# 历史与对比
dsh-geo history
dsh-geo trend                                    # 最近几次扫描的分数走势
dsh-geo diff .dsh-geo/history/<before>.json .dsh-geo/latest.json

# CI：低于阈值时退出码 3
dsh-geo scan https://journal123.com --save --fail-under 80
```

`scan --json` 输出 `{ scan, score }`（加了 `--save` 还会有 `saved` 与 `diff`），同一站点与 `--now` 下两次输出逐字节一致。

### CI：把结构质量做成回归门禁

```sh
# 首次：生成可提交的基线
dsh-geo ci https://journal123.com --now 2026-11-29T00:00:00Z --write-baseline geo-baseline.json

# 之后：与基线对比，回归或低于阈值就让 job 失败
dsh-geo ci https://journal123.com \
  --baseline geo-baseline.json \
  --fail-on-regression \
  --fail-under 60 \
  --now 2026-11-29T00:00:00Z \
  --json-file geo-report/audit.json
```

`ci` 会写出 Markdown 摘要（可直接进 `$GITHUB_STEP_SUMMARY`）和机器可读 JSON，并在不达标时以退出码 `3` 结束。

### GitHub Action

仓库根目录提供 composite action，可直接在站点仓库里引用：

```yaml
- uses: actions/checkout@v4
- uses: cobola/dsh-geo@v0.17.1
  with:
    url: https://journal123.com
    baseline: geo-baseline.json
    fail-on-regression: true
    fail-under: 60
    now: 2026-11-29T00:00:00Z
```

输入项、输出与完整示例见 [action.yml](action.yml) 与 [examples/](examples/)。

需要注意的三条边界：

- 基线一旦提交就是“被审阅过的文件”，工具只在没有基线时才写新文件，不会覆盖它；
- 基线若由另一版规则生成（升级过插件），本次不做分数对比，摘要会写明原因：否则规则变化会被读成站点回归。升级后重新生成一次基线即可；
- 阈值和回归门禁衡量的是结构指标，不衡量排名或流量。

CLI 也随 npm 包提供：`npx @cobola/dsh-geo --help`；完整参数见 `dsh-geo --help`。CI 示例见 [docs/CI.md](docs/CI.md)。

退出码：`0` 完成，`1` 运行错误，`2` 用法错误，`3` 低于 `--fail-under`。

## 评分模型

### Core：五维结构体检

| 维度 | 权重 | 回答的问题 |
|---|---|---|
| 可发现性 | 25 | 爬虫能否找到、抓取并索引页面 |
| 可解析性 | 20 | 不执行 JavaScript 时正文与结构是否仍可解析 |
| 可引用性 | 25 | 内容是否具备被 LLM 直接摘录的条件 |
| 实体与信任 | 15 | 站点身份是否可核实（HTTPS、组织实体、实体图 @id/sameAs、联系方式、安全头） |
| 机器说明书 | 15 | llms.txt、结构化数据、OpenGraph、feed、Link 提示 |

65 条可审计检查，维度内按权重归一化；`pass` 计 1、`warn` 计 0.5、`fail` 计 0、`skip` 移出分母。总分是五维加权平均。完整规则、阈值与修复建议见 **[docs/RULES.md](docs/RULES.md)**（由 `lib/rules.js` 生成）。

### 内容生成器（可选）

```sh
dsh-geo generate-llms https://journal123.com --out llms.txt
dsh-geo generate-faq  https://journal123.com --out faq.json
```

两者都**只从真实抓取的页面里提取**：llms.txt 的分节来自页面真实标题与锚点，FAQ 的答案是那个小节自己的正文。站点没有可用的问句时，不生成 FAQ，退出码 `4`。

需要说清楚的两条平台事实，生成的文件里也会写明：

- **Google Search 不使用 llms.txt**，它服务于其他 agent 与工具；
- **Google 在 2023-08 把 FAQ 富媒体结果限制到权威政府/健康站点**，绝大多数站点已拿不到，这段标记仍合法但不再是富媒体机会。

细节见 [docs/GENERATORS.md](docs/GENERATORS.md)。

### 平台适配：单独计分，不进 Core 总分

| Profile | 状态 | 覆盖内容 |
|---|---|---|
| Google | 已实现（作为 Core 的规范边界） | Googlebot、Search 技术要求、Google 明确不需要的 GEO 手段 |
| Bing / Copilot | 已实现 | Bingbot / BingPreview 可达性、页面级 bingbot 指令、sitemap、站长验证、`data-nosnippet` |
| 百度 | 已实现 | Baiduspider 与 Baiduspider-render 可达性、robots 编码、sitemap 与根目录位置、抓取稳定性、正文直出、TDK、移动端视口；百度 AI 引用标准未公开 |
| OpenAI / ChatGPT | 已实现 | `OAI-SearchBot` 与 `GPTBot` 分开检查，含训练策略误伤搜索的告警 |
| Perplexity | 已实现 | `PerplexityBot`（索引）与 `Perplexity-User`（实时抓取）分开检查 |

平台分在报告、CLI 与看板中单独显示，**从不计入 Core 总分**，也不代表任何平台的排名或引用结果。规则与官方来源见 [docs/PROFILES.md](docs/PROFILES.md)，Google 边界见 [docs/GOOGLE.md](docs/GOOGLE.md)。

fixture 基线（参考时间 `2026-06-15T00:00:00Z`，由测试锁定）：

| fixture | 总分 | 等级 | 说明 |
|---|---|---|---|
| `good-static` | 100.0 | A+ | 五维全部通过，证明满分可达 |
| `bad-spa` | 35.1 | F | 正文只在 JS 里，抓取器看到空壳 |
| `bad-robots` | 77.2 | B | 内容可读；第三方 AI 爬虫封禁会提示 warn，但 Googlebot 可抓取 |
| `bad-entity` | 94.7 | A+ | 结构完好，只有实体图错误：@id 分裂、类型冲突、sameAs 混入作品 |
| `bad-preview` | 98.6 | A+ | 结构完好，但入口页 nosnippet + max-snippet:0 + data-nosnippet |

## 安全边界

- **SSRF 防护**：只允许公网 http(s)。拒绝回环、私网、链路本地、CGNAT、NAT64/6to4/Teredo、文档网段与云元数据地址；域名先解析再校验，连接钉在校验过的 IP 上，每个重定向跳转重新校验；请求直连（`agent:false`），环境代理不能替换这条连接。
- **robots 默认生效**：`/llms.txt`、sitemap 与每一次重定向跳转都先检查；robots 5xx/不可访问按 RFC 9309 视为禁止抓取；空 200 视为全站允许。
- **重定向范围**：拒绝跨站重定向，只接受同站点的 `http → https` 或裸域 → `www`，并先加载目标源 robots。
- **限额**：默认 6 页、1.5 MB/响应、10 秒/请求（含整体截止）、同主机 250 ms（Crawl-delay 上限 5 秒）、HTML 解析深度 256 层。
- **写入范围**：只写 `<workspace>/.dsh-geo/`；`reportDir` 越界直接报错。扫描引擎本身不写文件。
- **私有目标双重确认**：面板开关 + 工具参数同时满足才允许回环/私网地址；云元数据地址（`169.254.169.254`、`100.100.100.200`、`fd00:ec2::254` 及其别名）即使开启私有目标也始终拒绝。
- **白帽建议**：修复建议只涉及服务端渲染、结构化数据、robots/sitemap、内容结构等正当手段。

## 已知边界

- **只读原始 HTML**：不执行 JavaScript，这是与检索管线对齐的设计；它不测渲染后的 DOM、Core Web Vitals、搜索排名、流量或真实 AI 引用。
- **不自动改代码**：`geo_fix_plan` 只产出清单；修改由 agent 或人完成，再用 `geo_scan` 验证。
- **边缘探测会多请求几次**：扫描会用 4 个 AI 搜索爬虫的 UA 各请求一次入口页（不跟随重定向），并请求一个固定不存在路径检查 soft 404（`--no-edge-probes` 可关闭这 5 个请求）；探测结果来自审计机 IP，只能说明边缘规则存在，不能证明真实爬虫 IP 也被拦。
- **看不到站点级开关**：Google 在 Search Console 里有一个「生成式 AI」控件，决定内容是否被用于 Google 搜索里的生成式 AI；这是后台设置，工具只读站点 HTML，判断不了。
- **只读 robots.txt，看不到 WAF/CDN 层的拦截**：如果 Cloudflare、AWS WAF 或 Bot Fight Mode 在边缘挡住 AI 爬虫，站点自己的 robots.txt 仍然「允许」；工具只能判断声明，判断不了实际是否放行（Perplexity 与 Anthropic 的文档都给出 IP 段与 WAF 放行方法，需自行核对）。
- **不查你的实体在别人那里**：不查询 Google Knowledge Graph 或 Wikidata 是否存在该实体，不检查 LinkedIn、GitHub、Crunchbase 等档案是否反向链接你，也不问 ChatGPT/Perplexity「这是谁」。这些需要外部数据且随时变化，工具只读你自己站点返回的 HTML；`sameAs` 只验证声明本身是否规范，不代表外部档案已创建或已指向你。
- **评规则不是真理**：分数用于同站点纵向对比，不适合跨站点绝对排名。规则可审计、可改，带版本号 `geo-rubric@7`，排序另有 `sort@2`。
- **面板只编辑默认值**：扫描结果出现在对话卡片中；趋势用 `dsh-geo trend` 查看（纯文本，不含图表）。
- **npm 上仅发布命令行与库**：作为 DSH 插件仍建议本地目录链接安装，确保读到当前 checkout。

## 开发与发布

```sh
npm test        # 运行完整测试套件，验证规则、平台、CI、MCP、工具、存储、面板、CLI 与安全边界
npm run docs    # 规则改动后重新生成 docs/RULES.md
```

npm 发布使用 GitHub Actions OIDC Trusted Publishing，不在仓库保存 npm 发布 token。首次发布前需在 npm 包设置登记 `cobola/dsh-geo` 与 `.github/workflows/publish.yml`；详见 [docs/NPM-TRUSTED-PUBLISHING.md](docs/NPM-TRUSTED-PUBLISHING.md)。

目录：

```
index.js            宿主半区：geo_scan / geo_fix_plan + Config
client.js           浏览器半区：settings.section 面板
lib/fetch.js        SSRF 防护 + 限额 HTTP 传输
lib/robots.js       robots.txt 解析
lib/html.js         无依赖 HTML 解析与事实抽取
lib/scan.js         抓取流程
lib/rules.js        65 条 Core 规则（唯一事实源）
lib/platforms/      平台 profile（Bing、百度、OpenAI、Perplexity 已实现）
lib/schema.js       schema.org 字段完整性、页面类型匹配
lib/generate.js     llms.txt 与 FAQ JSON-LD 生成器
lib/ci.js           CI 审计、基线与质量门禁
docs/WORKFLOW.md    一次完整的「改 → 扫 → 验证」
lib/mcp.js          stdio MCP server（零依赖手写 JSON-RPC）
bin/dsh-geo-mcp.js  MCP 二进制入口
docs/MCP.md         MCP 用法与协议行为
docs/OFFICIAL-GUIDANCE.md  官方文档核对表：每条规则对应哪句官方说明
docs/GENERATORS.md  生成器：只提取，不编造
lib/generate.js     llms.txt 与 FAQ JSON-LD 生成器
action.yml          GitHub composite action
lib/score.js        评分聚合（纯函数）
lib/report.js       报告/修复清单/diff 生成
lib/audit.js        工具与 CLI 共用的高层动作
lib/store.js        .dsh-geo/ 存储与路径约束
bin/dsh-geo.js      CLI
docs/RULES.md       规则手册（生成）
docs/GOOGLE.md      Google 生成式 AI 指南对照
docs/PROFILES.md    平台 profile 与官方来源边界
docs/CI.md          CI 基线与阈值
test/               fixture 与测试
```